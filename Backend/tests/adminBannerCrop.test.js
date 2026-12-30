const test = require('node:test');
const assert = require('node:assert/strict');
const { validateAdminBannerDimensions, validateBannerDimensions } = require('../utils/bannerSpecs');
test('admin banner crop accepts 1200 by 840 for every target and preserves legacy mobile banners', () => {
 for (const target of ['user','ecom','venue']) {
  assert.equal(validateAdminBannerDimensions(target,1200,840),'');
  assert.equal(validateAdminBannerDimensions(target,339,128),'');
  assert.notEqual(validateAdminBannerDimensions(target,1200,1200),'');
  assert.notEqual(validateAdminBannerDimensions(target,NaN,840),'');
  assert.notEqual(validateBannerDimensions(target,1200,840),'');
 }
});
