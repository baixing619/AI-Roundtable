'use strict';

const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');

const archiveName = /^([0-9]+)-[^/\\]*?(讨论会|全项目大会)([0-9]+)-([^/\\]+)\.md$/u;
const historyId = /^[cg][1-9][0-9]*$/u;

function historyError(code, message, cause) {
  return Object.assign(new Error(message, { cause }), { code });
}

function missingHistory() {
  return historyError('HISTORY_NOT_FOUND', '未找到该往届会议纪要。');
}

function invalidRoot() {
  return historyError('HISTORY_INVALID_ROOT', '往届会议目录必须是可用的实际目录。');
}

function duplicateHistory(id) {
  return historyError('HISTORY_DUPLICATE_ID', '往届会议编号重复：' + id);
}

function parseName(source) {
  const match = archiveName.exec(source);
  if (!match) return null;

  const [, orderText, type, numberText, topic] = match;
  const order = Number(orderText);
  const no = Number(numberText);
  const title = topic.trim();
  if (!title || !Number.isSafeInteger(order) || !Number.isSafeInteger(no) || order < 0 || no < 1) {
    return null;
  }

  const kind = type === '讨论会' ? 'council' : 'congress';
  return { id: (kind === 'council' ? 'c' : 'g') + no, title, kind, no, batch: null, order, source };
}

function isMissing(error) {
  return ['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code);
}

async function metadata(filename) {
  try {
    return await fs.lstat(filename, { bigint: true });
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

function sameFile(a, b) {
  return a.dev === b.dev && a.ino === b.ino;
}

async function assertDirectory(directory, identity) {
  const state = await metadata(directory);
  if (!state?.isDirectory() || !sameFile(state, identity)) throw invalidRoot();
}

async function scanHistory(root) {
  const configured = path.resolve(root);
  const identity = await metadata(configured);
  if (!identity?.isDirectory()) throw invalidRoot();

  const directory = await fs.realpath(configured);
  await assertDirectory(directory, identity);
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const candidates = entries
    .filter(entry => entry.isFile())
    .map(entry => parseName(entry.name))
    .filter(Boolean);
  return { directory, identity, candidates };
}

function dateFromMetadata(file) {
  const date = new Date(Number(file.mtimeMs));
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return String(date.getFullYear()).padStart(4, '0') + '-' + month + '-' + day;
}

async function listHistory(root) {
  const { directory, identity, candidates } = await scanHistory(root);
  const descriptions = await Promise.all(candidates.map(async entry => {
    const file = await metadata(path.join(directory, entry.source));
    return file?.isFile() ? { ...entry, date: dateFromMetadata(file) } : null;
  }));
  await assertDirectory(directory, identity);

  const seen = new Set();
  const result = descriptions.filter(Boolean);
  for (const entry of result) {
    if (seen.has(entry.id)) throw duplicateHistory(entry.id);
    seen.add(entry.id);
  }
  return result.sort((a, b) => b.order - a.order || a.source.localeCompare(b.source, 'zh-CN'));
}

function rolesInHeading(label) {
  const heading = label.replace(/^(?:[0-9]+|[一二三四五六七八九十]+)[、．. \t　]+/u, '');
  const subject = heading.replace(/\s*([、与和及/／])\s*/gu, '$1').split(/[\s：:]/u, 1)[0];
  const roles = new Set();
  for (const name of subject.split(/[、与和及/／]/u)) {
    if (name === '主对话') roles.add(name);
    if (/^主持(?:人|方|定下|确定|裁决|决定|的|选择|取舍|安排|回应|$)/u.test(name)) roles.add('主持');
    if (/^[\p{L}\p{N}·-]{1,18}席$/u.test(name) &&
        !/^(?:[0-9一二三四五六七八九十百零两第各全诸多众个这些该某席]|其他)+席$/u.test(name)) {
      roles.add(name);
    }
  }
  return [...roles];
}

function sectionsIn(text) {
  const headers = [];
  const lines = text.split(/(\r\n|\n|\r)/u);
  let offset = 0;
  let fence = null;

  for (let index = 0; index < lines.length; index += 2) {
    const line = index === 0 ? lines[index].replace(/^\uFEFF/u, '') : lines[index];
    const next = offset + lines[index].length + (lines[index + 1]?.length ?? 0);
    const marker = /^ {0,3}(\x60{3,}|~{3,})(.*)$/u.exec(line);

    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) {
        fence = null;
      }
    } else if (marker && (marker[1][0] === '~' || !marker[2].includes('\x60'))) {
      fence = marker[1];
    } else {
      const match = /^ {0,3}#{1,6}(?:[ \t]+|$)(.*)$/u.exec(line);
      if (match) {
        const label = match[1].replace(/(?:^|[ \t]+)#+[ \t]*$/u, '').trim();
        headers.push({ label, offset, next });
      }
    }
    offset = next;
  }

  if (!headers.length) return [{ label: '纪要', body: text, roles: [] }];
  const sections = headers.map((header, index) => ({
    label: header.label,
    body: text.slice(header.next, headers[index + 1]?.offset ?? text.length),
    roles: rolesInHeading(header.label)
  }));
  const preface = text.slice(0, headers[0].offset);
  if (preface.trim()) sections.unshift({ label: '纪要', body: preface, roles: [] });
  return sections;
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function batchNumber(value) {
  if (/^[0-9]+$/u.test(value)) return positiveInteger(value);

  const digits = '零一二三四五六七八九';
  const digitsOnly = /^[一二三四五六七八九]$/u;
  if (digitsOnly.test(value)) return digits.indexOf(value);
  const tens = /^([一二三四五六七八九])?十([一二三四五六七八九])?$/u.exec(value);
  if (tens) return digits.indexOf(tens[1] ?? '一') * 10 + digits.indexOf(tens[2] ?? '零');
  const hundreds = /^([一二三四五六七八九])百(?:([一二三四五六七八九]十[一二三四五六七八九]?)|零([一二三四五六七八九]))?$/u.exec(value);
  if (!hundreds) return null;
  const remainder = hundreds[2] ? batchNumber(hundreds[2]) : digits.indexOf(hundreds[3] ?? '零');
  return digits.indexOf(hundreds[1]) * 100 + remainder;
}

function declaredBatch(kind, sections) {
  if (kind === 'congress') return null;

  const first = sections[0];
  const paragraph = first.body.trimStart().split(/\r?\n[ \t]*\r?\n/u, 1)[0];
  for (const opening of [first.label, paragraph]) {
    const visible = opening.replace(/\[([^\]\r\n]+)\]\((?:<[^>]*>|[^)]*)\)/gu, '$1');
    const firstSentence = visible.split(/[。！？]/u, 1)[0];
    const declarations = Array.from(firstSentence.matchAll(
      /(?:^|[·｜|　])\s*(?:本(?:次|轮|会议)(?:对应|是)?\s*)?第\s*([0-9]+|[零一二三四五六七八九十百]+)\s*批(?=$|[\s：:·｜|，、-])/gu
    ), match => batchNumber(match[1]));
    const batches = new Set(declarations.filter(number => number !== null));
    if (batches.size === 1) return [...batches][0];
  }
  return null;
}

async function readHistory(root, id) {
  if (typeof id !== 'string' || !historyId.test(id)) throw missingHistory();
  const { directory, identity, candidates } = await scanHistory(root);
  const matches = candidates.filter(entry => entry.id === id);
  if (matches.length > 1) throw duplicateHistory(id);
  const entry = matches[0];
  if (!entry) throw missingHistory();

  const filename = path.join(directory, entry.source);
  const before = await metadata(filename);
  if (!before?.isFile()) throw missingHistory();

  // Open read-only and verify that the held handle belongs to the listed file before reading.
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  let handle;
  try {
    handle = await fs.open(filename, flags);
  } catch (error) {
    if (isMissing(error)) throw missingHistory();
    throw error;
  }

  let bytes;
  let opened;
  try {
    opened = await handle.stat({ bigint: true });
    const current = await metadata(filename);
    if (!opened.isFile() || !current?.isFile() || !sameFile(opened, before) || !sameFile(opened, current)) {
      throw missingHistory();
    }
    await assertDirectory(directory, identity);
    bytes = await handle.readFile();
  } finally {
    await handle.close();
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    throw historyError('HISTORY_ENCODING', '该会议纪要未采用有效的 UTF-8 编码。', error);
  }
  const sections = sectionsIn(text);
  return { ...entry, date: dateFromMetadata(opened), batch: declaredBatch(entry.kind, sections), text, sections };
}

module.exports = { listHistory, readHistory };
