// Called by the remote browser suite after a quantitative route has mounted.
import assert from 'node:assert/strict';

export async function verifyQuantRoute(page, route) {
  const root=page.locator('main .qstudio');
  const field=name=>root.locator('[name="'+name+'"]').first();
  if(route==='quant'){
    await field('track').selectOption('FI-2010 mid-price direction');
    await field('model').selectOption('Random forest');
    await root.getByRole('img',{name:'Reliability of top-class probabilities'}).waitFor();
    assert.match(await root.locator('.qresults').innerText(),/44[,]?848/);
    await field('track').selectOption('Daily EUR\/USD return');
    await field('fold').selectOption('First walk-forward');
    await root.getByRole('img',{name:'Histogram of all held-out forecast errors'}).waitFor();
    assert.match(await root.locator('.qresults').innerText(),/2020/);
    await field('bid').fill('0');await field('ask').fill('0');
    assert.match(await root.locator('output').innerText(),/Undefined/);
    await field('bid').fill('120');await field('ask').fill('70');
  }else if(route==='strategy'){
    const before=await root.locator('.qmetrics dd').first().innerText();
    await field('fee').fill('25');
    assert.notEqual(await root.locator('.qmetrics dd').first().innerText(),before);
    await field('trade').selectOption({index:1});
    assert.match(await root.locator('.qtrade').innerText(),/Subsequent marked equity/);
    await field('method').selectOption('Model score');await field('delay').fill('5');
    assert.match(await root.locator('.qresults').innerText(),/5-fix delay model/);
    assert.match(await root.locator('.qtrade').innerText(),/forecast bp/);
    await root.getByRole('button',{name:'Run exchange strategy'}).click();
    await root.locator('.qsim table').waitFor({state:'attached'});
    assert.match(await root.locator('.qsim').innerText(),/9,970.03/);
    await root.getByLabel('Exchange signal').selectOption('Order flow imbalance');
    await root.getByRole('button',{name:'Run exchange strategy'}).click();
    await root.locator('.qsim table').waitFor({state:'attached'});
    assert.match(await root.locator('.qsim').innerText(),/9,956.64/);
  }else if(route==='derivatives'){
    await field('spread').selectOption('Call calendar');
    await field('extraDays').fill('180');await field('calendarSpot').fill('120');
    assert.match(await root.locator('.qresults').innerText(),/Residual over intrinsic/);
    await field('mask').selectOption('Missing central quote');
    assert.equal(await root.locator('polygon').count(),26);
    await field('view').selectOption('Heatmap');
    const missing=root.getByRole('button',{name:'Inspect 0.5 year, moneyness 1',exact:true});
    assert.equal(await missing.innerText(),'Missing');await missing.click();
    await field('view').selectOption('Mesh');
  }else if(route==='risk'){
    const before=await root.locator('.qmetrics').last().innerText();
    await field('price').fill('-20');
    assert.notEqual(await root.locator('.qmetrics').last().innerText(),before);
    await field('concentration').fill('0');await field('varLimit').fill('0');
    assert.match(await root.locator('.qresults').innerText(),/Exceeds limit/);
  }
  if(['quant','strategy','risk'].includes(route)){
    const study=root.locator('.qv2');await study.locator('summary').click();
    await study.getByRole('link',{name:'Read the protocol, results and limitations'}).waitFor();
    if(route==='quant'){
      await study.getByRole('combobox',{name:/^Decision rule/}).selectOption('Expected cost');
      await study.getByRole('combobox',{name:/^Test period/}).selectOption('2010-06-11');
      assert.match(await study.locator('.qv2out').innerText(),/57,730/);
    }else if(route==='strategy'){
      await study.getByRole('combobox',{name:/^Shares initially ahead/}).selectOption('36');
      assert.match(await study.locator('.qv2queue').innerText(),/1.24%/);
    }else{
      assert.match(await study.locator('.qv2body').innerText(),/historical NYSE equities/);
    }
    await study.locator('summary').click();
  }
  assert.equal(await root.locator('.qerrors').innerText(),'');
}
