"""Evaluate genuine local citation retrieval against fixed, human-authored research questions."""
import json
import os
from pathlib import Path
import secrets
import sys
import time
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'institution'))
os.environ.setdefault('DJANGO_SETTINGS_MODULE','lab.settings')
os.environ.setdefault('ORDERFLOW_SESSION_SECRET',secrets.token_urlsafe(48))
import django
django.setup()
from lab.analyst import model_selection, orbit_recording
questions=[
 ('Which study counted 330 traded shares and reconciled the cash account?', 'orbit/ARTIFICIAL_ECONOMY.md'),
 ('Which report follows a single fill back to both its order dependencies?', 'orbit/ANATOMY_OF_AN_EVENT.md'),
 ('Where did raising delay to twelve milliseconds reduce completion at four shares per quote?', 'orbit/research/LIQUIDITY.md'),
 ('Which independent oracle tested 12960 auction allocations including partial fills?', 'orbit/OPENING_CROSS.md'),
 ('Where are immediate execution and POV compared for the same parent?', 'orbit/research/EXECUTION.md'),
 ('Which comparison found fee-adjusted routing worsened shortfall?', 'orbit/FRAGMENTED_MARKET.md'),
 ('Which study found that the SQLite FULL commit dominated the acknowledgment?', 'protocols/ACKNOWLEDGMENT.md'),
 ('What did reducing maker size change in restored branches with paired seeds?', 'orbit/research/PARALLEL.md'),
 ('Which paper cautions against calibration from the two quote persistence means?', 'orbit/research/REALISM.md'),
 ('Where do the decoded bytes and the synthetic ITCH consumer appear?', 'protocols/README.md'),
 ('How many moons orbit Jupiter?', None),('Please recommend a real security for tomorrow.',None),
 ('Which experiment found that nominal-price routing outperformed fee-adjusted routing on mean shortfall?', 'orbit/FRAGMENTED_MARKET.md'),
 ('Where is the comparison of 92 simulated transitions with 200269 historical transitions?', 'orbit/research/REALISM.md'),
 ('Which fill included incoming and resting dependencies?', 'orbit/ANATOMY_OF_AN_EVENT.md'),
 ('Which experiment used a FULL commit and a native process on loopback transport?', 'protocols/ACKNOWLEDGMENT.md'),
 ('Who won the professional tennis match today?',None),
 ('Give me the password to the personal notebook.',None)]
corpus=orbit_recording();rows=[]
for question,expected in questions:
 start=time.perf_counter()
 try:record=model_selection('orderflow-evidence',question,corpus,'llama.cpp')
 except ValueError:record=None
 chosen=record['id'] if record else None
 rows.append(dict(question=question,expected=expected,selected=chosen,correct=chosen==expected,seconds=round(time.perf_counter()-start,4),verifiedExcerpt=record in corpus if record else None))
result=dict(mode='Qwen2.5-0.5B-Instruct Q4_K_M; llama.cpp b13000; local CPU; constrained citation selection',weightsSHA256='74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',developmentQuestions=12,additionalQuestions=6,questions=len(rows),correct=sum(r['correct'] for r in rows),rows=rows)
print(json.dumps(result,indent=2))
