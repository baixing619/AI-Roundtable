'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const childProcess = require('node:child_process');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROCESS_TIMEOUT_MS = 5000;
const DEADLINE_MS = 5500;
const MAX_OUTPUT_BYTES = 256 * 1024;
const unavailable = (reason) => ({ available: false, reason });

function fromStatus(stdout, target) {
  let state;
  try {
    state = JSON.parse(stdout.replace(/^\uFEFF/, ''));
  } catch {
    return unavailable('消息桥状态格式无效');
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return unavailable('消息桥状态格式无效');
  }
  if (state.sidecar !== 'running') {
    return unavailable('消息桥离线或状态未知');
  }
  if (!Array.isArray(state.bindings)) {
    return unavailable('消息桥绑定状态不完整');
  }
  const matches = state.bindings.filter((binding) =>
    binding && typeof binding.id === 'string' &&
    binding.id.toLowerCase() === target
  );
  if (matches.length === 0) return unavailable('指定目标未绑定');
  if (matches.length !== 1) return unavailable('指定目标绑定不唯一');
  const binding = matches[0];
  if (binding.status !== 'CASCADE_RUN_STATUS_IDLE' || binding.busy !== 0) {
    return unavailable('指定目标忙或状态未知');
  }
  return { available: true };
}

async function probe(config) {
  const target = config?.gemini?.target;
  if (typeof target !== 'string' || !target.trim()) {
    return unavailable('未指定目标会话');
  }
  const normalized = target.trim().toLowerCase();
  if (!UUID.test(normalized)) return unavailable('目标会话标识无效');
  const environment = { ...process.env };
  const threadId = environment.CODEX_THREAD_ID?.trim();
  if (!threadId) return unavailable('当前对话标识不可用');
  const codexHome = environment.CODEX_HOME?.trim();
  if (!codexHome) return unavailable('消息桥目录不可用');
  environment.CODEX_THREAD_ID = threadId;
  environment.CODEX_HOME = codexHome;

  const bridge = path.join(
    codexHome, 'skills', 'antigravity-message-bridge', 'scripts', 'bridge.ps1'
  );
  try {
    const entry = await fs.stat(bridge);
    if (!entry.isFile()) return unavailable('消息桥不可用');
  } catch {
    return unavailable('消息桥不可用');
  }

  return new Promise((resolve) => {
    let child;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      resolve(result);
    };
    const deadline = setTimeout(() => {
      if (child) {
        try { child.kill(); } catch {}
        try { child.stdout?.destroy(); } catch {}
        try { child.stderr?.destroy(); } catch {}
        try { child.unref(); } catch {}
      }
      finish(unavailable('消息桥状态查询超时'));
    }, DEADLINE_MS);

    try {
      child = childProcess.execFile(
        'pwsh',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', bridge, 'status'],
        {
          encoding: 'utf8',
          timeout: PROCESS_TIMEOUT_MS,
          maxBuffer: MAX_OUTPUT_BYTES,
          windowsHide: true,
          shell: false,
          env: environment
        },
        (error, stdout, stderr) => {
          if (error) {
            if (error.killed || error.code === 'ETIMEDOUT') {
              return finish(unavailable('消息桥状态查询超时'));
            }
            if (error.code === 'ENOENT') {
              return finish(unavailable('PowerShell 7 不可用'));
            }
            const detail = typeof stderr === 'string' ? stderr : '';
            if (detail.includes('找不到 Antigravity 消息桥登记文件') ||
                detail.includes('登记的 bridge.mjs 路径无效')) {
              return finish(unavailable('消息桥未登记或登记无效'));
            }
            return finish(unavailable('消息桥状态查询失败'));
          }
          if (typeof stdout !== 'string') {
            return finish(unavailable('消息桥状态格式无效'));
          }
          return finish(fromStatus(stdout, normalized));
        }
      );
    } catch {
      finish(unavailable('消息桥状态查询失败'));
    }
  });
}

module.exports = { probe };