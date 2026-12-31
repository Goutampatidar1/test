const mongoose = require("mongoose");
const AppError = require("./AppError");

async function assertWalletTransactionsSupported(connection = mongoose.connection) {
  let hello;
  try { hello = await connection.db.admin().command({ hello: 1 }); }
  catch { throw new AppError("Wallet database is temporarily unavailable. Retry verification; do not pay again.", 503); }
  if (!hello.setName && hello.msg !== "isdbgrid") {
    throw new AppError("Wallet credit requires a transaction-capable database. Contact support; do not pay again.", 503);
  }
}

module.exports = { assertWalletTransactionsSupported };
