/** @type {import('next').NextConfig} */
module.exports = {
  output: 'standalone', reactStrictMode: true,
  // pdf.js (visor de consentimientos) intenta cargar «canvas» solo en Node; en el navegador no se usa
  webpack: (config) => { config.resolve.alias = { ...config.resolve.alias, canvas: false }; return config; },
};
