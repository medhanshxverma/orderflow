"""Compile temporary instrumented copies and interrupt the native state serializer/deserializer after one slot."""
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest.mock import patch
from checkpoints import ROOT,call,command

def run():
    rows=[]
    with tempfile.TemporaryDirectory() as td:
        work=Path(td);src=work/'engine';shutil.copytree(ROOT/'engine',src)
        (work/'build').mkdir()
        header=src/'checkpoint.hpp';original=header.read_text()
        for phase,needle,fault in [
            ('serializing_slots','for (const auto& x : b.orders) order(out, x);',
             'for (const auto& x : b.orders) { order(out, x); std::_Exit(74); }'),
            ('restoring_slots','b.orders.push_back(x);','b.orders.push_back(x); std::_Exit(75);')]:
            assert original.count(needle)==1
            header.write_text('#include <cstdlib>\n'+original.replace(needle,fault))
            subprocess.run(['c++','-std=c++20','-O2',str(src/'stream.cpp'),'-o',str(work/'build/orderflow-stream')],check=True)
            db=work/(phase+'.db')
            call(db,[command(i) for i in range(1,32)])
            control=work/(phase+'-control.db');shutil.copy(db,control);call(control,[command(32)])
            if phase=='restoring_slots':call(db,[command(32)],32)
            with patch('stream.ROOT',work):
                try:call(db,[command(32)] if phase=='serializing_slots' else ['state'],32,True)
                except RuntimeError as err:assert 'stopped before acknowledgement' in str(err)
                else:raise AssertionError('native fault did not fire')
            tail=['state',command(32),*(command(i) for i in range(33,49)),'state']
            assert call(db,tail,existing=True)==call(control,tail)
            rows.append(dict(phase=phase,interruptedAfterSlots=1,verifiedWithProductionBinary=True,byteIdenticalSuffix=True))
    return rows

if __name__=='__main__':
    result=run();(ROOT/'protocols/native-interruption-results.json').write_text(json.dumps(result,indent=2)+'\n');print(result)
