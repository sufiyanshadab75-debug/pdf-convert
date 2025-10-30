const express = require('express');
const multer = require('multer');
const cors = require('cors');
const archiver = require('archiver');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
  origin: 'http://localhost:8080' // Change this before deployment
}));

const upload = multer({ dest: 'uploads/' });

app.post('/api/convert', upload.array('files'), async (req, res) => {
  const targetFormat = req.body.targetFormat;
  const files = req.files;
  
  if (!files || files.length === 0) {
    return res.status(400).json({ error: 'No files uploaded' });
  }

  const outputFolder = path.join(__dirname, 'converted');
  if (!fs.existsSync(outputFolder)) fs.mkdirSync(outputFolder);

  const convertedFiles = [];

  try {
    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase().slice(1);
      const inputPath = file.path;
      const outputFileName = path.basename(file.originalname, path.extname(file.originalname)) + '.' + targetFormat;
      const outputPath = path.join(outputFolder, outputFileName);

      if (ext !== targetFormat) {
        await new Promise((resolve, reject) => {
          exec(`libreoffice --headless --convert-to ${targetFormat} --outdir ${outputFolder} ${inputPath}`, (error) => {
            if (error) reject(error);
            else resolve();
          });
        });
      } else {
        fs.copyFileSync(inputPath, outputPath);
      }
      convertedFiles.push(outputPath);
    }

    const zipName = `converted-${Date.now()}.zip`;
    const zipPath = path.join(outputFolder, zipName);
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => {
      files.forEach(f => fs.unlinkSync(f.path));
      convertedFiles.forEach(f => {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      });
      res.download(zipPath, zipName, () => {
        fs.unlinkSync(zipPath);
      });
    });

    archive.on('error', err => { throw err; });

    archive.pipe(output);

    convertedFiles.forEach(f => archive.file(f, { name: path.basename(f) }));

    archive.finalize();

  } catch (error) {
    console.error('Conversion error:', error);
    res.status(500).json({ error: 'Conversion failed' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
