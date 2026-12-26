// Drawings are kept in this browser's localStorage. If storage is blocked or full the app keeps working and says so.
const K = 'fishhook.', mem = {};
export let storageOk = true;
const get = k => { try { const v = localStorage.getItem(K + k); return v == null ? mem[k] ?? null : v; } catch { return mem[k] ?? null; } };
const put = (k, v) => { mem[k] = v; try { localStorage.setItem(K + k, v); storageOk = true; } catch { storageOk = false; } return storageOk; };
const del = k => { delete mem[k]; try { localStorage.removeItem(K + k); } catch { /* memory copy already gone */ } };
const json = (k, d) => { try { return JSON.parse(get(k)) ?? d; } catch { return d; } };

export const listDocs = () => json('docs', []).sort((a, b) => b.t - a.t);
export function saveDoc(d) { const l = json('docs', []).filter(x => x.id !== d.id); l.push({ id: d.id, name: d.name, t: Date.now() }); return put('doc.' + d.id, JSON.stringify(d)) && put('docs', JSON.stringify(l)); }
export const loadDoc = id => json('doc.' + id, null);
export function deleteDoc(id) { del('doc.' + id); put('docs', JSON.stringify(json('docs', []).filter(x => x.id !== id))); }
export const loadSettings = d => ({ ...d, ...json('settings', {}) });
export const saveSettings = s => put('settings', JSON.stringify(s));
