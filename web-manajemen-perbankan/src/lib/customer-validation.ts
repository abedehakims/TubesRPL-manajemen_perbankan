export const NIK_PATTERN_SOURCE =
  String.raw`\d{6}(?:0[1-9]|[12]\d|3[01]|4[1-9]|5\d|6\d|7[01])(?:0[1-9]|1[0-2])\d{6}`

export const PHONE_PATTERN_SOURCE =
  String.raw`(?:0|\+?62)8[1-9]\d{7,10}`

export const EMAIL_PATTERN_SOURCE =
  String.raw`[A-Za-z0-9.!#$%&'*+/=?^_{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+`

const nikPattern = new RegExp(`^${NIK_PATTERN_SOURCE}$`)
const phonePattern = new RegExp(`^${PHONE_PATTERN_SOURCE}$`)
const emailPattern = new RegExp(`^${EMAIL_PATTERN_SOURCE}$`)

export function isValidNik(value: string) {
  if (!nikPattern.test(value)) return false

  const encodedDay = Number(value.slice(6, 8))
  const month = Number(value.slice(8, 10))
  const yearSuffix = Number(value.slice(10, 12))
  const day = encodedDay > 40 ? encodedDay - 40 : encodedDay
  const canBeLeapYear = [1900 + yearSuffix, 2000 + yearSuffix].some(
    (year) => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0),
  )
  const daysPerMonth = [31, canBeLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

  return day <= daysPerMonth[month - 1]
}

export function isValidIndonesianPhone(value: string) {
  return phonePattern.test(value)
}

export function isValidEmail(value: string) {
  return value.length <= 254 && emailPattern.test(value)
}

export function isValidIdrAmount(value: number) {
  return Number.isSafeInteger(value) && value >= 0
}
