"""Validate published sufficient statistics without private data or Python packages."""
import hashlib
import json
from pathlib import Path
import unittest
HERE=Path(__file__).resolve().parent
PUB=HERE.parents[1]/'public/quant'
def load(name):return json.loads((PUB/name).read_text())

class Evidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):cls.fi=load('fi-v02.json')
    def test_protocol_dates_and_inputs(self):
        f=self.fi
        self.assertEqual(f['protocolSha256'],hashlib.sha256((HERE/'PROTOCOL.md').read_bytes()).hexdigest())
        members=json.loads((HERE/'fi-members.json').read_text())['members']
        self.assertEqual(list(range(1,11)),sum(f['roles'].values(),[]))
        for row in f['days']:
            self.assertEqual(members[row['member']]['sha256'],row['sha256'])
            self.assertEqual(row['included']+row['opposedOmitted']+row['edgeRowsOmitted'],row['sourceRows'])
            self.assertEqual(row['included'],sum(row['classCounts']))
            self.assertEqual(row['midpointRow51AgreesForward'],1)
    def test_pooled_decisions_and_weighted_loss(self):
        fi=self.fi
        for model in fi['models'].values():
            for result in model['decisions'].values():
                mat=[[sum(day['confusion'][i][j] for day in result['days']) for j in range(3)] for i in range(3)]
                stats=result['pooled']
                self.assertEqual(stats['confusion'],mat)
                self.assertEqual(stats['n'],sum(sum(r) for r in mat))
                self.assertAlmostEqual(stats['accuracy'], sum(mat[i][i] for i in range(3))/stats['n'])
                loss=sum(mat[i][j]*fi['lossMatrix'][i][j] for i in range(3) for j in range(3))
                self.assertAlmostEqual(loss/stats['n'],stats['decisionLoss'])
                for i in range(3):
                    self.assertAlmostEqual(stats['recall'][i],mat[i][i]/max(1,sum(mat[i])))
                    self.assertAlmostEqual(stats['precision'][i],mat[i][i]/max(1,sum(row[i] for row in mat)))
                self.assertAlmostEqual(sum(stats['f1'])/3,stats['macroF1'])
    def test_threshold_calibration_and_full_target(self):
        n=sum(r['included'] for r in self.fi['days'][6:])
        all_n=sum(r['sourceRows']-r['edgeRowsOmitted'] for r in self.fi['days'][6:])
        for model in self.fi['models'].values():
            rank=model['selectionF1'].index(max(model['selectionF1']))
            self.assertEqual(model['thresholdMultiplier'],self.fi['thresholdGrid'][rank])
            for mode in ('unmapped','calibrated'):
                self.assertEqual(n,sum(v[0] for v in model[mode]['bins']))
                self.assertGreaterEqual(model[mode]['brier'],0)
            self.assertEqual(model['allTransitionsRow51Secondary']['n'],all_n)
    def test_interval_coverage_and_date_separation(self):
        for r in load('fx-intervals-v02.json'):
            self.assertLess(r['fitLastTarget'],r['calibrationFirstDecision'])
            self.assertLess(r['calibrationLastTarget'],'2023')
            for m in r['test'].values():self.assertAlmostEqual(m['coverage'],m['covered']/m['n'])
        for eras in load('equity-v02.json')['periods'].values():
            for r in eras:self.assertAlmostEqual(r['coverage'],r['covered']/r['n'])
    def test_execution_grids(self):
        d=load('execution-v02.json');self.assertEqual(len(d['fx']),36)
        combos={(r['year'],r['delay'],r['fee'],r['capacity']) for r in d['fx']};self.assertEqual(len(combos),36)
        for r in d['fx']:
            self.assertAlmostEqual(r['fillRate'],r['executed']/r['requested'])
            self.assertAlmostEqual(r['finalEquity']/10000-1,r['net'])
        for r in d['queues']:
            self.assertEqual(r['trials'],r['full']+r['partial']+r['unfilled'])
            self.assertEqual(r['requested'],24*r['trials'])
            self.assertAlmostEqual(r['shareFillRate'],r['executed']/r['requested'])
if __name__=='__main__':unittest.main()
