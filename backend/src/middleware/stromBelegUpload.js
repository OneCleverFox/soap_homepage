const multer = require('multer');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, fieldSize: 1024, fields: 15, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return callback(new Error('Bitte ein JPG-, PNG- oder WebP-Bild auswählen.'));
    }
    callback(null, true);
  }
});

function isValidImage(file) {
  const bytes = file.buffer;
  if (file.mimetype === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (file.mimetype === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}

module.exports = (req, res, next) => {
  upload.single('bild')(req, res, (error) => {
    if (error) {
      const message = error.code === 'LIMIT_FILE_SIZE' ? 'Das Belegbild darf höchstens 5 MB groß sein.'
        : error.code?.startsWith('LIMIT_') ? 'Der Upload enthält zu viele oder zu große Felder oder Dateien.' : error.message;
      return res.status(400).json({ success: false, message });
    }
    if (req.file && !isValidImage(req.file)) return res.status(400).json({ success: false, message: 'Das Belegbild hat ein ungültiges Bildformat.' });
    next();
  });
};
