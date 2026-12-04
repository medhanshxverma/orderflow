"""Perturbation checks for decision-time features, probability rules and calibration."""
import json
import unittest
import numpy as np
from fi_experiment import signed_features,metrics,LOSS,adjusted
from uncertainty import run,PUBLIC

class Pipeline(unittest.TestCase):
    def test_no_future_feature_access_and_forward_label(self):
        rng=np.random.default_rng(1579)
        raw=np.cumsum(rng.integers(-1,2,size=(120,40)),axis=0).astype(float)
        ix,keep,x,y,_=signed_features(raw); cutoff=70
        alternative=raw.copy();alternative[cutoff+1:]+=rng.normal(size=alternative[cutoff+1:].shape)*200
        _,_,new_x,_,_=signed_features(alternative)
        np.testing.assert_array_equal(x[ix<=cutoff],new_x[ix<=cutoff])
        for row,i in enumerate(ix):
            differences=np.diff(raw[i-8:i+1],axis=0)
            np.testing.assert_array_equal(np.sign(differences).mean(0),x[row,40:])
            if keep[row]:self.assertEqual(y[row],np.sign((raw[i+1,0]+raw[i+1,2])-(raw[i,0]+raw[i,2]))+1)
    def test_positive_affine_normalization_invariance(self):
        raw=np.random.default_rng(12).normal(size=(80,40))
        before=signed_features(raw);after=signed_features(raw*np.linspace(.2,2,40)+np.linspace(-3,3,40))
        for u,v in zip(before,after):np.testing.assert_array_equal(u,v)
    def test_asymmetric_actions(self):
        p=np.array([[.22,.62,.16],[.03,.01,.96],[.06,.89,.05]])
        np.testing.assert_array_equal(adjusted(p,4),[0,2,1])
        optimal=(p@LOSS).argmin(1)
        for i,a in enumerate(optimal):self.assertEqual((p[i]@LOSS)[a],min(p[i]@LOSS))
        self.assertAlmostEqual(metrics(np.array([0,1,2]),np.array([1,2,0]))['decisionLoss'],1.5)
    def test_uncertainty_band_sealed_before_holdout(self):
        rows=json.loads((PUBLIC/'fx.json').read_text());initial=run(rows)
        changed=[[d,p*(1.11 if d>='2023' else 1)] for d,p in rows]
        later=run(changed)
        for a,b in zip(initial,later):
            self.assertEqual(a['halfWidthBp'],b['halfWidthBp'])
            self.assertEqual(a['calibrationN'],b['calibrationN'])
            self.assertEqual(a['orderStatistic'],b['orderStatistic'])
if __name__=='__main__':unittest.main()
