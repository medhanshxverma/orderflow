"""Check input provenance, chronology, labels, probabilities and deterministic reruns."""
from pathlib import Path
import hashlib
import json
import unittest
import numpy as np
from studies import PUBLIC, classification, daily, prob_model, synthetic


class ForecastChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw=json.loads((PUBLIC/'studies.json').read_text())
    def test_freeze_and_chronology(self):
        self.assertEqual(hashlib.sha256((PUBLIC/'fx.json').read_bytes()).hexdigest(),self.raw['fxSha256'])
        for task in ['micro','daily']:
            for f in self.raw[task]:
                self.assertLess(f['train'][1],f['test'][0])
                self.assertGreater(f['n'],100)
        for f in self.raw['micro']:
            self.assertLess(f['train'][1]+1,f['test'][0]-11)
    def test_generator_prefix_invariance(self):
        short=synthetic(100)
        long=synthetic(150)
        for a,b in zip(short,long):
            np.testing.assert_array_equal(a,b[:len(a)])
        self.assertEqual(short[0].shape[1:],(12,8))
    def test_final_baseline_and_confusion(self):
        x,y,t=synthetic()
        mask=t+1<3400-11;hold=t>=3400
        p=prob_model('Training prior',x[mask],y[mask],x[hold])
        actual=classification(y[hold],p)
        for key in ['accuracy','macroF1','brier','confusion']:
            self.assertEqual(actual[key],self.raw['micro'][-1]['models']['Training prior'][key])
        with self.assertRaises(ValueError):
            classification(y[hold],p*2)
    def test_feature_and_target_alignment(self):
        rows=json.loads((PUBLIC/'fx.json').read_text())
        indices={d:i for i,(d,_) in enumerate(rows)}
        final=self.raw['daily'][-1]['models']
        for day,target,forecast in final['return']['Random walk']['predictionSample']:
            i=indices[day]
            self.assertAlmostEqual(target,10000*np.log(rows[i+1][1]/rows[i][1]),places=4)
            self.assertEqual(forecast,0)
        for day,target,_ in final['volatility']['EWMA (.94)']['predictionSample']:
            i=indices[day];px=[r[1] for r in rows[i:i+6]]
            self.assertAlmostEqual(target,np.sqrt(np.mean(np.diff(np.log(px))**2)*252)*100,places=4)
    def test_daily_regeneration(self):
        latest=daily()[-1]['models']
        for track in latest:
            for name,model in latest[track].items():
                old=self.raw['daily'][-1]['models'][track][name]
                self.assertAlmostEqual(model['RMSE'],old['RMSE'],places=6)
    def test_historical_confusion_and_calibration(self):
        fi=json.loads((PUBLIC/'fi-study.json').read_text())
        for m in fi['models'].values():
            c=np.asarray(m['confusion'])
            self.assertEqual(int(c.sum()),fi['nTest'])
            self.assertAlmostEqual(c.trace()/c.sum(),m['accuracy'])
            self.assertEqual(sum(x[0] for x in m['calibration']),fi['nTest'])

if __name__=='__main__':unittest.main()
