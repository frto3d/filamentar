/*
 * Meranie skutočnej spotreby cez smart zásuvku v lokálnej sieti (HTTP, bez cloudu).
 * Podporované: Shelly Gen2/Gen3/Plus (RPC), Shelly Gen1 (Plug S) a Tasmota.
 * Vracia okamžitý príkon (W) a celkové počítadlo energie (kWh).
 */
const { lanJson } = require('./lan');

async function readPlug(plug) {
  if (!plug || !plug.type || plug.type === 'none' || !plug.ip) return null;
  const ch = Math.max(0, Math.round(Number(plug.channel) || 0));
  if (plug.type === 'shelly2') {
    const j = await lanJson(plug.ip, `/rpc/Switch.GetStatus?id=${ch}`);
    return { powerW: Number(j.apower) || 0, totalKWh: (Number(j.aenergy && j.aenergy.total) || 0) / 1000, on: !!j.output };
  }
  if (plug.type === 'shelly1') {
    const j = await lanJson(plug.ip, `/status`);
    const m = (j.meters && j.meters[ch]) || {};
    return { powerW: Number(m.power) || 0, totalKWh: (Number(m.total) || 0) / 60000, on: !!(j.relays && j.relays[ch] && j.relays[ch].ison) };
  }
  if (plug.type === 'tasmota') {
    const j = await lanJson(plug.ip, `/cm?cmnd=Status%2010`);
    const e = (j.StatusSNS && j.StatusSNS.ENERGY) || {};
    return { powerW: Number(e.Power) || 0, totalKWh: Number(e.Total) || 0, on: null };
  }
  throw new Error('Neznámy typ zásuvky');
}

module.exports = { readPlug };
