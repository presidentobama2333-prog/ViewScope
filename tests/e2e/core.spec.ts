import {test,expect} from '@playwright/test';
test('游客事实观点图、证据来源和历史时间门控',async({page})=>{
 await page.goto('/explore/demo-1');await expect(page.getByText('合成演示报告',{exact:true})).toBeVisible();
 await expect(page.locator('.react-flow__node .argument-node.fact')).toHaveCount(5);await expect(page.locator('.react-flow__node .argument-node.opinion')).toHaveCount(7);
 await page.locator('.network-filters button').filter({hasText:/^事实主张$/}).click();await expect(page.locator('.react-flow__node .argument-node.opinion')).toHaveCount(0);
 await page.locator('.network-filters button').filter({hasText:/^全部$/}).click();await page.getByRole('button',{name:'重新布局',exact:true}).click();
 await page.locator('.react-flow__node[data-id="c5"]').click();await expect(page.locator('.evidence')).toContainText('观点依据事实主张');
 await expect(page.getByRole('link',{name:/打开知乎检索/}).first()).toHaveAttribute('href',/^https:\/\/www.zhihu.com\/search/);
 await expect(page.locator('.research-information')).not.toHaveAttribute('open','');await expect(page.locator('.research-layout .metric-grid')).toHaveCount(0);
 await page.getByRole('button',{name:'历史视角',exact:true}).click();await expect(page.getByRole('heading',{name:'年代待核实',exact:true})).toBeVisible();
 const md=page.waitForEvent('download');await page.getByRole('button',{name:'Markdown',exact:true}).click();expect((await md).suggestedFilename()).toMatch(/\.md$/);
});
test('排名曲线导出与游客偏好',async({page})=>{
 await page.goto('/');await expect(page.getByText(/^(真实数据模式|演示数据模式)$/)).toBeVisible();const switchDemo=page.getByRole('button',{name:'切换演示数据',exact:true});if(await switchDemo.isVisible())await switchDemo.click();const menu=page.getByRole('button',{name:'打开导航',exact:true});if(await menu.isVisible())await menu.click();await page.getByRole('button',{name:'热榜趋势',exact:true}).click();await expect(page.getByText('合成排名演示',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'48小时',exact:true}).click();const png=page.waitForEvent('download');await page.getByRole('button',{name:'导出 PNG',exact:true}).click();expect((await png).suggestedFilename()).toMatch(/demo-rank.png/);
 await page.getByLabel('动画速度').selectOption('4');const video=page.waitForEvent('download',{timeout:45000});await page.getByRole('button',{name:'导出视频',exact:true}).click();expect((await video).suggestedFilename()).toMatch(/\.(webm|mp4)$/);
 await page.goto('/discover');await page.getByRole('button',{name:'保存兴趣'}).click();await expect(page.getByRole('status')).toBeVisible();
});
test('管理鉴权及OAuth禁用明确可见',async({page})=>{await page.goto('/settings');await expect(page.getByRole('button',{name:'知乎 OAuth 暂未启用'})).toBeDisabled();await page.goto('/admin');await page.getByRole('button',{name:'连接控制台'}).click();await expect(page.getByRole('alert')).toContainText('INVALID_INPUT');await page.getByLabel('管理员令牌').fill('not-a-real-admin-token');await page.getByRole('button',{name:'连接控制台'}).click();await expect(page.getByRole('alert')).toContainText('ADMIN_REQUIRED');});
