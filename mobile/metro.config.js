// Configuração do Metro (bundler do React Native).
// Única mudança em relação ao padrão do Expo: o Metro também enxerga a pasta
// /shared (fora de /mobile), onde ficam os textos jurídicos e as categorias usados
// pelo app e pelo site. O atalho de import '@shared/*' vem do tsconfig.json.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../shared')];

module.exports = config;
