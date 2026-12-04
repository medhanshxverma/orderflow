import json
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest
import zipfile
from independent_depth import compare_checkpoint, verify_itch, compare_lobster_layers
from v02_study import framed_prefix
import gzip
from generate import generate
from lobster import depth, message, compare, process
from local_replay import itch_tape, lobster_tape

HERE = Path(__file__).resolve().parent
STOCK = b"SIM     "
u4 = lambda n: struct.pack(">I",n)
u8 = lambda n: struct.pack(">Q",n)


def frame(kind,body,locate=1,t=1000):
    payload = kind.encode()+struct.pack(">HH",locate,0)+t.to_bytes(6,"big")+body
    return struct.pack(">H",len(payload))+payload


def add(ref=1, qty=10, side=b"B", price=10000):
    return frame("A",u8(ref)+side+u4(qty)+STOCK+u4(price))


class Itch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scratch=tempfile.TemporaryDirectory(); cls.root=Path(cls.scratch.name)
        cls.bin=cls.root/"itch"
        flags=["-fsanitize=address,undefined","-fno-omit-frame-pointer"] if os.environ.get("HISTORY_SANITIZE")=="1" else []
        subprocess.run([os.environ.get("CXX","c++"),"-std=c++20","-O1","-g",*flags,str(HERE/"itch.cpp"),"-o",str(cls.bin)],check=True)

    @classmethod
    def tearDownClass(cls):
        cls.scratch.cleanup()

    def run_input(self,data,*args):
        path=self.root/"case.itch";path.write_bytes(data)
        return subprocess.run([str(self.bin),str(path),*args],capture_output=True,text=True)

    def test_complete_order_chain(self):
        raw=add()+frame("E",u8(1)+u4(3)+u8(101))+frame("C",u8(1)+u4(2)+u8(102)+b'Y'+u4(10020))
        raw+=frame("U",u8(1)+u8(2)+u4(7)+u4(10001))+frame("X",u8(2)+u4(3))+frame("D",u8(2))
        p=self.run_input(raw,"--events");self.assertEqual(p.returncode,0,p.stderr)
        events=[json.loads(l) for l in p.stdout.splitlines()]
        self.assertEqual([e['quantity'] for e in events],[10,3,2,7,3,4])
        self.assertEqual(events[2]['price'],10020);self.assertEqual(events[3]['newRef'],'2')
        self.assertEqual(json.loads(self.run_input(raw).stdout)['openOrders'],0)

    def test_non_display_and_state(self):
        dir_record=frame("R",STOCK+b" "*20)
        # H contains state, reserved byte, and four reason bytes.
        h=frame("H",STOCK+b"H     ")
        f=frame("F",u8(56)+b"S"+u4(3)+STOCK+u4(10020)+b"EDUC")
        raw=dir_record+h+f+frame("P",u8(0)+b"B"+u4(2)+STOCK+u4(10000)+u8(11))
        raw+=frame("Q",u8(999)+STOCK+u4(10001)+u8(12)+b"O")+frame("B",u8(12))+frame("Z",b"")
        p=self.run_input(raw);self.assertEqual(p.returncode,0,p.stderr)
        result=json.loads(p.stdout);self.assertEqual(result["openOrders"],1);self.assertEqual(result['unsupported'],{"Z":1})

    def test_invalid_inputs(self):
        cases={"partial header":b'\x00',"partial body":add()[:-1],"invalid length":b'\x00\x00',
               "wrong schema length":frame("D",u8(1)+b'X'),"bad side":add(side=b'X'),"zero shares":add(qty=0),
               "unknown ref":frame('D',u8(45)),"oversized decrement":add()+frame('X',u8(1)+u4(11)),
               "duplicate":add()+add(),"terminal ref reuse":add()+frame('D',u8(1))+add(),
               "wrong locate":add()+frame('D',u8(1),2),"duplicate replace":add()+frame('U',u8(1)+u8(1)+u4(1)+u4(10)),
               "outside date":frame('S',b'O',t=2**48-1),"oversized frame":b'\xff\xff'}
        for name,data in cases.items():
            with self.subTest(name=name):
                result=self.run_input(data); self.assertEqual(result.returncode,1);self.assertIn("frame",result.stderr)
                self.assertNotIn("Sanitizer",result.stderr)

    def test_administrative_fields_and_unsupported_modes(self):
        directory = frame("R", STOCK + b" " * 20)
        flags = frame("Y", STOCK + b"2") + frame("L", b"ABCD" + STOCK + b"NSA")
        output = self.run_input(directory + add() + flags, "--events", "--strict")
        self.assertEqual(output.returncode, 0, output.stderr)
        _, _, sho, maker = [json.loads(line) for line in output.stdout.splitlines()]
        self.assertEqual(sho["state"], "2")
        self.assertEqual((maker["participant"], maker["primaryMaker"], maker["makerMode"], maker["state"]),
                         ("ABCD", "N", "S", "A"))
        self.assertEqual(json.loads(self.run_input(directory + add() + flags).stdout)["openOrders"], 1)
        for raw in (frame("Y", STOCK+b"3"), frame("L", b"ABCD"+STOCK+b"QNA"),
                    frame("L", b"ABCD"+STOCK+b"NXA"), frame("L", b"ABCD"+STOCK+b"YNX"),
                    frame("L", b"    "+STOCK+b"YNA"), frame("Y", b"OTHER   "+b"0"), frame("L", b"")):
            with self.subTest(raw=raw):
                self.assertEqual(self.run_input(directory+raw, "--strict").returncode, 1)
        unsupported = frame("J", b" " * 7)
        self.assertFalse(json.loads(self.run_input(unsupported, "--events").stdout)["supported"])
        self.assertIn("frame 1: unsupported", self.run_input(unsupported, "--strict").stderr)

    def test_independent_selected_checkpoints(self):
        raw = frame("R", STOCK+b" "*20) + add() + frame("Y", STOCK+b"0")
        path = self.root / "synthetic-prefix.itch"
        path.write_bytes(raw)
        stats = verify_itch(path, self.bin, ("SIM",))
        self.assertEqual(stats["orderRecordMismatches"], 0)
        self.assertEqual(stats["depthCellMismatches"], 0)
        self.assertEqual(stats["bySymbol"]["SIM"]["depthCellsCompared"], 1)
        broken = {"sequence": 3, "records": [["SIM", "1", "B", 10000, 9]]}
        compare_checkpoint({1: ("SIM", "B", 10000, 10)}, broken, 3, ("SIM",), stats)
        self.assertEqual((stats["orderRecordMismatches"], stats["depthCellMismatches"]), (1, 1))
        prefix, remainder = framed_prefix(gzip.compress(raw + frame("D", u8(1))[:5]))
        self.assertEqual((prefix, remainder), (raw, 5))

    def test_local_itch_export_rejects_unsupported_earlier_frame(self):
        path = self.root/"unsupported.itch"
        path.write_bytes(frame("R", STOCK+b" "*20) + frame("J", b" "*7) + add())
        dest = self.root/"unsupported-replay.json"
        with self.assertRaisesRegex(ValueError, "rejected"):
            itch_tape(path, self.bin, "SIM", dest, 0, 1)
        self.assertFalse(dest.exists())

    def test_extreme_fields(self):
        r=self.run_input(add(ref=2**64-1,qty=2**32-1,price=2**32-1),"--events")
        self.assertEqual(json.loads(r.stdout)["ref"],str(2**64-1))

    def test_private_itch_export(self):
        raw=frame("R",STOCK+b" "*20)+add()+frame('C',u8(1)+u4(3)+u8(9)+b'N'+u4(20000))+frame('D',u8(1))
        path=self.root/"source.itch";path.write_bytes(raw);out=self.root/"replay.json"
        itch_tape(path,self.bin,"SIM",out,0,8)
        tape=json.loads(out.read_text());self.assertFalse(tape["synthetic"])
        self.assertEqual(tape["frames"][1]["bids"],[[10000,7]])
        self.assertEqual(tape["frames"][-1]["bids"],[])


class Samples(unittest.TestCase):
    def test_synthetic_generator(self):
        expected=json.loads((HERE.parent/'public/data/history.json').read_text())
        self.assertEqual(json.loads(json.dumps(generate())),expected)
        for a,b in zip(expected["frames"],expected["frames"][1:]):
            old=dict(a[b["side"]+"s"]);new=dict(b[b["side"]+"s"])
            self.assertEqual(new.get(b["price"],0)-old.get(b["price"],0),b["quantity"]*(1 if b["kind"]=="add" else -1))
            self.assertLess(b["bids"][0][0],b["asks"][0][0])

    def test_lobster_boundaries(self):
        self.assertEqual(depth(["9999999999","0","-9999999999","0"],1),{"asks":{},"bids":{}})
        for fields in [["9999999999","1","-1","0"],["100","0","99","4"]]:
            with self.assertRaises(ValueError): depth(fields,1)
        with self.assertRaises(ValueError):message(["bad","1","1","1","1","1"])
        a={"asks":{110:2},"bids":{100:3}};b={"asks":{109:9},"bids":{100:3}}
        event={"type":1,"price":109,"quantity":9,"direction":-1}
        self.assertEqual(compare(a,b,event,1),(2,0))
        event["quantity"]=8
        self.assertEqual(compare(a,b,event,1),(2,1))

    def test_fractional_nanosecond_input(self):
        fields = ["1.000000001004", "1", "7", "5", "10", "1"]
        data = message(fields)
        self.assertEqual(data["ns"], 1000000001)
        self.assertEqual(data["sourceSeconds"], fields[0])
        self.assertNotIn("sourceSeconds", message(["1.000000001"] + fields[1:]))
        for invalid in ("NaN", "Inf", "-0.1", "86400", "1.0000000011"):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                message([invalid] + fields[1:])
        with tempfile.TemporaryDirectory() as folder:
            archive, out = Path(folder)/"fixture.zip", Path(folder)/"replay.json"
            with zipfile.ZipFile(archive, "w") as z:
                prefix = "SIM_2000-01-01_0_100_"
                z.writestr(prefix+"message_1.csv", ",".join(fields) + "\n")
                z.writestr(prefix+"orderbook_1.csv", "12,2,10,5\n")
            self.assertEqual(process(archive)["subNanosecondSourceRows"], 1)
            lobster_tape(archive, out, 0, 1)
            self.assertEqual(json.loads(out.read_text())["frames"][0]["sourceSeconds"], fields[0])

    def test_cross_layer_asof_and_repeated_timestamp(self):
        with tempfile.TemporaryDirectory() as folder:
            def fixture(name, states):
                archive = Path(folder)/name
                prefix = "SIM_2000-01-01_0_100_"
                with zipfile.ZipFile(archive, "w") as z:
                    z.writestr(prefix+"message_10.csv", "".join(f"{t},1,7,1,100,1\n" for t, _ in states))
                    rows = []
                    for _, qty in states:
                        cells = [v for i in range(10) for v in (101+i, 1, 100-i, qty)]
                        rows.append(",".join(map(str,cells))+"\n")
                    z.writestr(prefix+"orderbook_10.csv", "".join(rows))
                return archive
            shallow = fixture("ten.zip", [(1,1), (1,2), (3,4)])
            deep = fixture("deeper.zip", [(1,2), (2,2), (3,5)])
            stats = compare_lobster_layers(shallow, deep)
            self.assertEqual((stats["alignedInstants"], stats["asOfInstants"], stats["stateMismatches"]), (2,1,1))

    def test_pairing_and_local_export(self):
        with tempfile.TemporaryDirectory() as folder:
            folder=Path(folder);p=folder/"s.zip"
            prefix="SIM_2000-01-01_0_100_"
            with zipfile.ZipFile(p,"w") as z:
                z.writestr(prefix+"message_1.csv","1,1,3,4,100,1\n1.01,4,3,2,100,1\n")
                z.writestr(prefix+"orderbook_1.csv","101,5,100,4\n101,5,100,2\n")
            self.assertEqual(process(p)["levelMismatches"],0)
            out=folder/"local.json";lobster_tape(p,out,0,2)
            frame=json.loads(out.read_text())["frames"][1];self.assertEqual(frame["t"],10)
            self.assertEqual(frame["trade"],{"price":100,"quantity":2})
            with zipfile.ZipFile(p,"w") as z:
                z.writestr(prefix+"message_1.csv","1,1,3,4,100,1\n");z.writestr(prefix+"orderbook_1.csv","")
            with self.assertRaises(ValueError): process(p)


if __name__=="__main__":
    unittest.main()
