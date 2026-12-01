const raw = 'https://raw.githubusercontent.com/Drako01/contractivo/main/';
const repo = 'https://github.com/Drako01/contractivo/blob/main/';
export const previewPaths = ['branding/assets/previews/control-center-dark.png','branding/assets/previews/control-center-light.png'];

export function marketplaceReadme(source) {
  const start = source.indexOf('Contractivo is a local-first');
  if (start < 0) throw new Error('Product README introduction missing');
  let body = source.slice(start);
  for (const path of previewPaths) {
    if (!body.includes('](' + path + ')')) throw new Error('Missing product preview: ' + path);
    body = body.replaceAll('](' + path + ')', '](' + raw + path + ')');
  }
  body = body.replaceAll('](docs/', '](' + repo + 'docs/').replaceAll('](LICENSE)', '](' + repo + 'LICENSE)');
  if (/!\[[^\]]*\]\((?!https:\/\/)[^)]+\)/u.test(body) || /!\[[^\]]*\]\([^)]*\.svg\)/iu.test(body)) {
    throw new Error('Marketplace README requires HTTPS PNG preview URLs');
  }
  return '# Contractivo\n\n' + body;
}
