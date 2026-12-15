// Enigma2 stores a service reference as:
//   type:flags:data[0]:data[1]:data[2]:data[3]:data[4]:data[5]:data[6]:data[7]:path:name
// That is 10 numeric fields before the path. eServiceReference() in Enigma2 parses
// with sscanf("%d:%d:%x:%x:%x:%x:%x:%x:%x:%x:%n", ...) and reads the eight data[]
// fields after type/flags. Writing an extra numeric field shifts "path" onto a
// numeric token and turns the URL into the service name, so the receiver lists a
// channel that can never tune. Keep exactly 10 numeric fields before the path.
//
// Colons inside the URL must be percent-encoded because ':' separates the service
// fields. Enigma2 runs urlDecode() on the path once, so a literal '%' in the original
// URL has to be encoded as %25 to survive that decode unchanged.
export function encodeEnigma2ServiceUrl(value: string) {
  return value
    .replace(/%/g, "%25")
    .replace(/:/g, "%3a")
    .replace(/\?/g, "%3f")
    .replace(/=/g, "%3d")
    .replace(/&/g, "%26")
    .replace(/#/g, "%23")
    .replace(/\s/g, character => `%${character.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

export function buildEnigma2ServiceReference(url: string, options: { sid?: string; serviceType?: number } = {}) {
  const serviceType = options.serviceType ?? 4097;
  const sid = options.sid ?? "0";
  // type : flags : data[0]=tv : data[1]=sid : data[2..7] = 0 (6 fields)
  return `${serviceType}:0:1:${sid}:0:0:0:0:0:0:${encodeEnigma2ServiceUrl(url)}`;
}

export function sanitizeEnigma2Text(value: string) {
  return value.replace(/[\r\n]/g, " ").trim();
}

export function buildEnigma2BouquetText(name: string, channels: { name: string; url: string }[]) {
  const lines = [`#NAME ${sanitizeEnigma2Text(name)}`];
  for (const [index, channel] of channels.entries()) {
    const sid = (0x100 + index).toString(16).toUpperCase();
    lines.push(`#SERVICE ${buildEnigma2ServiceReference(channel.url, { sid })}`);
    lines.push(`#DESCRIPTION ${sanitizeEnigma2Text(channel.name)}`);
  }
  return `${lines.join("\n")}\n`;
}
