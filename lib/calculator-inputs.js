'use strict';

/* Shared calculator-input sanitation and contact-field validation.
   The Baby Name Generator intentionally does not request a name or DOB. */

const MAX_FIELDS = 40;
const MAX_VALUE_LENGTH = 300;

function sanitizeInputs(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const clean = {};

  Object.keys(source).slice(0, MAX_FIELDS).forEach((key) => {
    if (!/^[a-z][a-z0-9_]{0,39}$/i.test(key)) return;
    const value = source[key];
    if (value == null || typeof value === 'object') return;
    clean[key] = String(value).replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_VALUE_LENGTH);
  });

  if (clean.name) clean.name = clean.name.replace(/\s+/g, ' ').slice(0, 120);
  if (clean.partner) clean.partner = clean.partner.replace(/\s+/g, ' ').slice(0, 120);
  if (clean.phone) clean.phone = clean.phone.replace(/\s+/g, ' ').slice(0, 24);
  return clean;
}

function validDob(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  const today = new Date();

  return year >= 1900 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getTime() <= Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
}

function validPhone(value) {
  if (!value || !/^[+0-9 ()-]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

function validateCalculatorInputs(tool, raw) {
  const inputs = sanitizeInputs(raw);
  const isBabyName = tool === 'babyName';
  const isNameGame = tool === 'love' || tool === 'flames';

  if (!isBabyName && !inputs.name) {
    return { ok: false, error: 'Please enter your name.', field: 'name' };
  }
  if (!isBabyName && !isNameGame && !validDob(inputs.dob)) {
    return { ok: false, error: 'Please enter a valid date of birth.', field: 'dob' };
  }
  if (!validPhone(inputs.phone)) {
    return { ok: false, error: 'Please enter a valid Phone or WhatsApp number.', field: 'phone' };
  }
  if (isNameGame && !inputs.partner) return { ok: false, error: 'Please enter the other name.', field: 'partner' };
  if (tool === 'matchMaking') {
    if (!inputs.partner) return { ok: false, error: "Please enter your partner's name.", field: 'partner' };
    if (!validDob(inputs.partner_dob)) return { ok: false, error: "Please enter your partner's valid date of birth.", field: 'partner_dob' };
    if (!inputs.place) return { ok: false, error: 'Please select your city of birth.', field: 'place' };
    if (!inputs.partner_place) return { ok: false, error: "Please select your partner's city of birth.", field: 'partner_place' };
    if (inputs.first_role !== 'bride' && inputs.first_role !== 'groom') {
      return { ok: false, error: 'Please choose your traditional scoring role.', field: 'first_role' };
    }
  }

  return { ok: true, inputs };
}

module.exports = { sanitizeInputs, validDob, validPhone, validateCalculatorInputs };
