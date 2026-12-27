// Spesa Intelligente: tiene un file nel TUO Google Drive e lo passa ai telefoni di casa.
// Il file è cifrato dall'app: qui dentro non si legge niente. Lo script tocca solo quel file.
var NOME = 'spesa-famiglia.json';

function doGet() {
  return ContentService.createTextOutput('Lo spazio di famiglia è attivo. Copia questo indirizzo nell\'app.');
}

function doPost(e) {
  var r = JSON.parse(e.postData.contents);
  var memoria = PropertiesService.getScriptProperties();
  var turno = LockService.getScriptLock();
  turno.waitLock(20000); // un telefono alla volta
  try {
    var giro = Number(memoria.getProperty('giro') || 0);
    var file = trova(memoria.getProperty('file'));
    if (r.op === 'scrivi') {
      // Qualcuno ha scritto nel frattempo: prima si uniscono le novità.
      if (r.giro !== giro) return rispondi({ giro: giro, conflitto: true, testo: leggi(file) });
      if (file) file.setContent(r.testo);
      else { file = DriveApp.createFile(NOME, r.testo, 'application/json'); memoria.setProperty('file', file.getId()); }
      memoria.setProperty('giro', String(giro + 1));
      return rispondi({ giro: giro + 1 });
    }
    return rispondi(file && r.giro === giro ? { giro: giro } : { giro: giro, testo: leggi(file) });
  } finally { turno.releaseLock(); }
}

function trova(id) {
  if (!id) return null;
  try { var f = DriveApp.getFileById(id); return f.isTrashed() ? null : f; } catch (x) { return null; }
}
function leggi(file) { return file ? file.getBlob().getDataAsString() : ''; }
function rispondi(x) { return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON); }
