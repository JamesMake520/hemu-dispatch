'use strict'

function fail(status, message) {
  throw Object.assign(new Error(message), {status})
}

function amount(raw, digits, min, max, label) {
  const s = String(raw)
  if (!['string','number'].includes(typeof raw) || s.length > 20 ||
      !/^\d+(\.\d+)?$/.test(s) || (s.split('.')[1] || '').length > digits ||
      Number(s) < min || Number(s) > max) fail(422, label + '超出范围或精度不正确')
  return Number(s)
}

function shipment(lock, input) {
  if (!lock) fail(422, '请先确认采购报价')
  const capacity = amount(input?.capacity, 0, 0, 100000, '接收容量')
  const price = amount(input?.price, 2, 0.01, 999, '申报价')
  const destination = input.destination
  if (!['呼和浩特 · 城南屠宰场','包头 · 东河屠宰场','赤峰 · 松山屠宰场'].includes(destination)) {
    fail(422, '请选择有效的接收单位')
  }
  // 申报价升序，同价时乙先于本批，本批先于甲。
  const ahead = (price >= 12.65 ? 100 : 0) + (price > 12.80 ? 150 : 0)
  const n = Math.min(Number(lock.n), capacity - ahead)
  if (n <= 0) fail(422, '本批没有分配到接收容量')
  return {n, capacity, price, destination}
}

function scaled(value, digits) {
  const [whole, fraction = ''] = String(value).split('.')
  return BigInt(whole + fraction.padEnd(digits, '0'))
}

// 全程使用整数，运费按分配头数比例分摊，最后统一舍入到分。
function yuan(numerator, denominator) {
  const magnitude = numerator < 0n ? -numerator : numerator
  const cents = (magnitude + denominator / 2n) / denominator
  return Number(numerator < 0n ? -cents : cents) / 100
}

function settlement(lock, ship, input) {
  if (!ship) fail(422, '请先确认调运申报')
  const actual = amount(input?.actual, 2, 0.01, 10000000, '实际到厂净重')
  const final = amount(input?.final, 4, 0.0001, 10000, '实际销售单价')
  const extra = amount(input?.extra, 2, 0, 1000000000, '实际运输及其他费用')
  const heads = BigInt(lock.n), n = BigInt(ship.n)
  const weight = n * scaled(lock.kg, 2)
  const cost = weight * scaled(lock.price, 4)
  const revenue = scaled(actual, 2) * scaled(final, 4)
  const profit = yuan(revenue - cost - scaled(extra, 2) * 10000n, 10000n)
  const estimate = weight * (10000n - scaled(lock.loss, 2)) * scaled(lock.sell, 4)
  const expected = yuan((estimate - cost * 10000n) * heads - scaled(lock.fee, 2) * n * 100000000n,
    100000000n * heads)
  return {n:ship.n, actual, final, extra, profit, expected}
}

module.exports = {fail, shipment, settlement}
