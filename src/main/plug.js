/*
 * Meranie skutočnej spotreby cez smart zásuvku v lokálnej sieti (HTTP, bez cloudu).
 * Podporované: Shelly Gen2/Gen3/Plus (RPC), Shelly Gen1 (Plug S) a Tasmota.
 * Vracia okamžitý príkon (W) a celkové počítadlo energie (kWh).
 */
async function getJson(url, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs || 4000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

async function readPlug(plug) {
  if (!plug || !plug.type || plug.type === 'none' || !plug.ip) return null;
  const host = String(plug.ip).replace(/^https?:\/\//, '').replace(/\/$/, '');
  const ch = Number(plug.channel) || 0;
  if (plug.type === 'shelly2') {
    const j = await getJson(`http://${host}/rpc/Switch.GetStatus?id=${ch}`);
    return { powerW: Number(j.apower) || 0, totalKWh: (Number(j.aenergy && j.aenergy.total) || 0) / 1000, on: !!j.output };
  }
  if (plug.type === 'shelly1') {
    const j = await getJson(`http://${host}/status`);
    const m = (j.meters && j.meters[ch]) || {};
    return { powerW: Number(m.power) || 0, totalKWh: (Number(m.total) || 0) / 60000, on: !!(j.relays && j.relays[ch] && j.relays[ch].ison) };
  }
  if (plug.type === 'tasmota') {
    const j = await getJson(`http://${host}/cm?cmnd=Status%2010`);
    const e = (j.StatusSNS && j.StatusSNS.ENERGY) || {};
    return { powerW: Number(e.Power) || 0, totalKWh: Number(e.Total) || 0, on: null };
  }
  throw new Error('Neznámy typ zásuvky');
}

module.exports = { readPlug };
