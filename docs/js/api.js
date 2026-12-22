'use strict';

window.API = {
  async call(method, ...args) {
    if (!window.api || typeof window.api[method] !== 'function') {
      throw new Error(`IPC method "${method}" is unavailable.`);
    }
    const res = await window.api[method](...args);
    if (!res || res.ok === false) {
      throw new Error((res && res.error) || 'Operation failed.');
    }
    return res.data;
  }
};
