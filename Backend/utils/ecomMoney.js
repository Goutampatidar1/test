// Keep cart and checkout amounts in rupees with paise precision.
function roundMoney(value) {
  return Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;
}

module.exports = { roundMoney };
