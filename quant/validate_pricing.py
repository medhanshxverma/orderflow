"""Generate an independent fixture using QuantLib's BlackCalculator."""
from pathlib import Path
import json
from math import exp, sqrt
import QuantLib as ql

rows = []
for kind in ("call","put"):
    for spot,strike,t,rate,yield_,vol in [(100,100,1,.05,0,.2),(85,103,.25,.025,.015,.36),(110,95,.8,-.01,.02,.21),(1.2,1.15,.02,0,0,.12)]:
        payoff = ql.PlainVanillaPayoff(ql.Option.Call if kind=="call" else ql.Option.Put,strike)
        calc = ql.BlackCalculator(payoff,spot*exp((rate-yield_)*t),vol*sqrt(t),exp(-rate*t))
        rows.append(dict(inputs=dict(s=spot,k=strike,t=t,r=rate,q=yield_,v=vol,kind=kind),
                         expected=dict(price=calc.value(),delta=calc.delta(spot),gamma=calc.gamma(spot),
                                       theta=calc.theta(spot,t),vega=calc.vega(t),rho=calc.rho(t))))
def call(spot,strike,years,rate,yield_,vol):
    if not spot: return 0
    pay=ql.PlainVanillaPayoff(ql.Option.Call,strike)
    return ql.BlackCalculator(pay,spot*exp((rate-yield_)*years),vol*sqrt(years),exp(-rate*years)).value()

calendar=[]
for yield_ in [0,.015,-.015]:
    for shocked in [0,70,100,130]:
        near=call(100,100,1,.05,yield_,.2)
        far=call(100,100,1.25,.05,yield_,.2)
        remaining=call(shocked,100,.25,.05,yield_,.2)
        calendar.append(dict(yield_=yield_,spot=shocked,near=near,far=far,mark=remaining,pnl=100*(remaining-max(0,shocked-100)-(far-near))))
Path(__file__).with_name("quantlib.json").write_text(json.dumps({"version":ql.__version__,"cases":rows,"calendar":calendar},indent=2)+"\n")
