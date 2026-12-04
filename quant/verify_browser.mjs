// Called by the remote browser suite after a quantitative route has mounted.
import assert from 'node:assert/strict';

export async function verifyQuantRoute(page, route) {
  const root=page.locator('main .qstudio');
  const field=name=>root.locator('[name="'+name+'"]').first();
  if(route==='quant'){
    await field('track').selectOption('FI-2010 mid-price direction');
    await field('model').selectOption('Random forest');
    assert.match(await root.locator('.qresults').innerText(),/44[,]?848/);
    await field('track').selectOption('Daily EUR\/USD return');
    await field('fold').selectOption('First walk-forward');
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
    await root.getByRole('button',{name:'Run exchange strategy'}).click();
    await root.locator('.qsim table').waitFor({state:'attached'});
    assert.match(await root.locator('.qsim').innerText(),/9,970.03/);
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
  }
  assert.equal(await root.locator('.qerrors').innerText(),'');
}
