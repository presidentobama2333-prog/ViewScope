import {test,expect} from '@playwright/test';

test.skip(process.env.VIEWSCOPE_SHOWCASE_TEST !== "1", "Requires the packaged V1.5 showcase");
test('真实快照的精选、证据和历史视角',async({page})=>{
 await page.goto('/');
 await expect(page.getByText('真实数据 · 只读参赛展示',{exact:true})).toBeVisible();
 await expect(page.locator('.topic-card .card-top .rank')).toHaveCount(30);
 await page.getByRole('button',{name:/护学岗跨期研究｜从高峰勤务到警力配置/}).click();
 await expect(page.locator('.react-flow__node')).toHaveCount(11);
 await page.getByText('以列表查看节点（适合手机）',{exact:true}).click();
 await page.locator('.node-browser').getByRole('button',{name:/2023年初部署/}).click();
 await expect(page.locator('.evidence .quote-card a[href*="512341"]')).toBeVisible();
 await page.getByRole('button',{name:'历史视角',exact:true}).click();
 for(const id of ['604124023','11194269317','23628185227','2112910820833284698'])
  await expect(page.locator('.history-layout a[href*="'+id+'"]')).toBeVisible();
 await expect(page.getByRole('button',{name:'深度研究',exact:true})).toHaveCount(0);
});
test('排名半点、归档覆盖、缺口和动画导出',async({page})=>{
 await page.goto('/trends');
 await expect(page.locator('.topic-picker button').first()).toContainText('次入榜');
 await page.getByText('查看采样状态台账',{exact:true}).click();
 for(const label of ['19:30','归档部分覆盖','未采样','成功采样']) await expect(page.locator('.sample-log')).toContainText(label);
 const png=page.waitForEvent('download');
 await page.getByRole('button',{name:'导出 PNG',exact:true}).click();
 expect((await png).suggestedFilename()).toBe('viewscope-live-rank.png');
 await page.getByLabel('动画速度').selectOption('4');
 const video=page.waitForEvent('download',{timeout:45000});
 await page.getByRole('button',{name:'导出视频',exact:true}).click();
 expect((await video).suggestedFilename()).toMatch(/排名采样\.(webm|mp4)$/);
});
test('展示模式可从模拟返回真实快照',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'切换演示数据'}).click();
 await expect(page.getByText('演示数据模式',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'切换真实数据'}).click();
 await expect(page.getByText('真实数据 · 只读参赛展示',{exact:true})).toBeVisible();
});
