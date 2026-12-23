'use strict';
// Primeira carga da aba Marketing. Uso: node scripts/importar-marketing.js dados.json
// Os arquivos vão antes para EM_DATA_DIR/marketing/<perfil>/...
const fs = require('node:fs');
const { importar } = require('../lib/marketing');
console.log('Importado:', importar(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))));
