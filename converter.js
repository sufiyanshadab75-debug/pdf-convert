const path = require('path');
const fs = require('fs');
const { jsPDF } = require('jspdf');
const sharp = require('sharp');
const { promisify } = require('util');
const { exec } = require('child_process');
const execPromise = promisify(exec);

// Optional: For office document conversions
let libre;
try {
    libre = require('libreoffice-convert');
} catch (e) {
    console.warn('libreoffice-convert not available. Office document conversions disabled.');
}

const convertAsync = libre ? promisify(libre.convert) : null;

/**
 * Main conversion function supporting 20+ file formats
 * @param {string} inputPath - Path to input file
 * @param {string} targetFormat - Target format extension
 * @param {string} outputDir - Output directory
 * @param {Object} options - Conversion options
 */
async function convertFile(inputPath, targetFormat, outputDir, options = {}) {
    const inputExt = path.extname(inputPath).toLowerCase().substring(1);
    const baseName = path.basename(inputPath, path.extname(inputPath));
    const outputPath = path.join(outputDir, `${baseName}.${targetFormat}`);

    // Validate input file exists
    if (!fs.existsSync(inputPath)) {
        throw new Error(`Input file not found: ${inputPath}`);
    }

    // Ensure output directory exists
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    try {
        // Route to appropriate conversion method
        if (isImageFormat(targetFormat)) {
            return await convertToImage(inputPath, outputPath, targetFormat, options);
        } else if (targetFormat === 'pdf') {
            return await convertToPDF(inputPath, outputPath, inputExt, options);
        } else if (targetFormat === 'txt') {
            return await convertToText(inputPath, outputPath, inputExt);
        } else if (['json', 'xml', 'csv'].includes(targetFormat)) {
            return await convertToDataFormat(inputPath, outputPath, targetFormat, inputExt);
        } else if (isOfficeFormat(targetFormat)) {
            return await convertToOfficeFormat(inputPath, outputPath, targetFormat);
        } else if (isAudioFormat(targetFormat)) {
            return await convertAudio(inputPath, outputPath, targetFormat, options);
        } else if (isVideoFormat(targetFormat)) {
            return await convertVideo(inputPath, outputPath, targetFormat, options);
        } else if (targetFormat === 'zip') {
            return await createZipArchive(inputPath, outputPath);
        } else if (targetFormat === 'base64') {
            return await convertToBase64(inputPath, outputPath);
        } else {
            throw new Error(`Conversion to ${targetFormat} not supported`);
        }
    } catch (error) {
        throw new Error(`Conversion failed: ${error.message}`);
    }
}

/**
 * Convert to image formats (JPG, PNG, WebP, GIF, BMP, ICO, SVG)
 */
async function convertToImage(inputPath, outputPath, format, options = {}) {
    const inputExt = path.extname(inputPath).toLowerCase().substring(1);
    
    // If input is already an image
    if (isImageFormat(inputExt)) {
        const sharpInstance = sharp(inputPath);

        // Apply resize if specified
        if (options.resize && options.width && options.height) {
            sharpInstance.resize(parseInt(options.width), parseInt(options.height), {
                fit: options.fit || 'contain',
                background: { r: 255, g: 255, b: 255, alpha: 0 }
            });
        }

        // Apply quality settings
        const quality = options.quality || 90;

        // Convert based on format
        switch (format) {
            case 'jpg':
            case 'jpeg':
                await sharpInstance.jpeg({ quality }).toFile(outputPath);
                break;
            case 'png':
                await sharpInstance.png({ 
                    quality,
                    compressionLevel: 9 
                }).toFile(outputPath);
                break;
            case 'webp':
                await sharpInstance.webp({ quality }).toFile(outputPath);
                break;
            case 'gif':
                await sharpInstance.gif().toFile(outputPath);
                break;
            case 'bmp':
                await sharpInstance.toFormat('bmp').toFile(outputPath);
                break;
            case 'ico':
                await sharpInstance.resize(256, 256).png().toFile(outputPath);
                break;
            case 'avif':
                await sharpInstance.avif({ quality }).toFile(outputPath);
                break;
            default:
                await sharpInstance.toFile(outputPath);
        }
        
        return outputPath;
    } else if (inputExt === 'pdf') {
        // Convert PDF to image (requires pdf-poppler or similar)
        throw new Error('PDF to image conversion requires additional dependencies');
    } else {
        throw new Error(`Cannot convert ${inputExt} to ${format}`);
    }
}

/**
 * Convert various formats to PDF
 */
async function convertToPDF(inputPath, outputPath, inputExt, options = {}) {
    const pageSize = options.pageSize || 'a4';
    const orientation = options.orientation || 'portrait';
    const compress = options.compress !== false;

    if (['jpg', 'jpeg', 'png', 'webp'].includes(inputExt)) {
        // Image to PDF
        await convertImageToPDF(inputPath, outputPath, { pageSize, orientation });
    } else if (['doc', 'docx', 'xlsx', 'pptx', 'odt', 'ods'].includes(inputExt)) {
        // Office to PDF
        if (!convertAsync) {
            throw new Error('LibreOffice not available for document conversion');
        }
        await convertOfficeToPDF(inputPath, outputPath);
    } else if (inputExt === 'txt') {
        // Text to PDF
        await convertTextToPDF(inputPath, outputPath, { pageSize, orientation });
    } else if (inputExt === 'html') {
        // HTML to PDF (requires Puppeteer)
        throw new Error('HTML to PDF conversion requires Puppeteer');
    } else {
        throw new Error(`Cannot convert ${inputExt} to PDF`);
    }

    return outputPath;
}

/**
 * Convert image to PDF with options
 */
async function convertImageToPDF(inputPath, outputPath, options = {}) {
    const doc = new jsPDF({
        orientation: options.orientation || 'portrait',
        unit: 'mm',
        format: options.pageSize || 'a4'
    });

    // Get image dimensions
    const metadata = await sharp(inputPath).metadata();
    const imgBuffer = await sharp(inputPath).jpeg({ quality: 90 }).toBuffer();
    const imgData = `data:image/jpeg;base64,${imgBuffer.toString('base64')}`;

    // Calculate dimensions to fit page
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const ratio = Math.min(pageWidth / metadata.width, pageHeight / metadata.height);
    
    const imgWidth = metadata.width * ratio * 0.9;
    const imgHeight = metadata.height * ratio * 0.9;
    const x = (pageWidth - imgWidth) / 2;
    const y = (pageHeight - imgHeight) / 2;

    doc.addImage(imgData, 'JPEG', x, y, imgWidth, imgHeight);
    fs.writeFileSync(outputPath, doc.output());
}

/**
 * Convert text to PDF
 */
async function convertTextToPDF(inputPath, outputPath, options = {}) {
    const doc = new jsPDF({
        orientation: options.orientation || 'portrait',
        unit: 'mm',
        format: options.pageSize || 'a4'
    });

    const text = fs.readFileSync(inputPath, 'utf8');
    const lines = doc.splitTextToSize(text, 180);
    
    doc.setFontSize(12);
    doc.text(lines, 15, 15);
    fs.writeFileSync(outputPath, doc.output());
}

/**
 * Convert Office documents to PDF
 */
async function convertOfficeToPDF(inputPath, outputPath) {
    const inputBuffer = fs.readFileSync(inputPath);
    const pdfBuffer = await convertAsync(inputBuffer, '.pdf', undefined);
    fs.writeFileSync(outputPath, pdfBuffer);
}

/**
 * Convert to Office formats (DOCX, XLSX, PPTX)
 */
async function convertToOfficeFormat(inputPath, outputPath, format) {
    if (!convertAsync) {
        throw new Error('LibreOffice not available for document conversion');
    }
    
    const inputBuffer = fs.readFileSync(inputPath);
    const ext = `.${format}`;
    const outputBuffer = await convertAsync(inputBuffer, ext, undefined);
    fs.writeFileSync(outputPath, outputBuffer);
}

/**
 * Convert to plain text
 */
async function convertToText(inputPath, outputPath, inputExt) {
    if (inputExt === 'pdf') {
        // Requires pdf-parse or similar
        throw new Error('PDF to text conversion requires pdf-parse package');
    } else if (['doc', 'docx'].includes(inputExt)) {
        // Requires mammoth or textract
        throw new Error('Office to text conversion requires additional packages');
    } else if (isImageFormat(inputExt)) {
        // Requires OCR (tesseract.js)
        throw new Error('Image to text conversion requires OCR (tesseract.js)');
    } else {
        // Copy as text
        const content = fs.readFileSync(inputPath, 'utf8');
        fs.writeFileSync(outputPath, content, 'utf8');
    }
    
    return outputPath;
}

/**
 * Convert to data formats (JSON, XML, CSV)
 */
async function convertToDataFormat(inputPath, outputPath, targetFormat, inputExt) {
    const content = fs.readFileSync(inputPath, 'utf8');
    
    if (inputExt === 'json' && targetFormat === 'csv') {
        const data = JSON.parse(content);
        const csv = jsonToCSV(data);
        fs.writeFileSync(outputPath, csv, 'utf8');
    } else if (inputExt === 'csv' && targetFormat === 'json') {
        const json = csvToJSON(content);
        fs.writeFileSync(outputPath, JSON.stringify(json, null, 2), 'utf8');
    } else if (targetFormat === 'xml') {
        // Basic JSON to XML conversion
        const data = JSON.parse(content);
        const xml = jsonToXML(data);
        fs.writeFileSync(outputPath, xml, 'utf8');
    } else {
        throw new Error(`Conversion from ${inputExt} to ${targetFormat} not implemented`);
    }
    
    return outputPath;
}

/**
 * Convert audio formats (requires FFmpeg)
 */
async function convertAudio(inputPath, outputPath, format, options = {}) {
    const bitrate = options.bitrate || '192k';
    
    try {
        await execPromise(
            `ffmpeg -i "${inputPath}" -b:a ${bitrate} -vn "${outputPath}"`
        );
        return outputPath;
    } catch (error) {
        throw new Error(`FFmpeg audio conversion failed: ${error.message}. Ensure FFmpeg is installed.`);
    }
}

/**
 * Convert video formats (requires FFmpeg)
 */
async function convertVideo(inputPath, outputPath, format, options = {}) {
    const bitrate = options.bitrate || '1000k';
    
    try {
        await execPromise(
            `ffmpeg -i "${inputPath}" -b:v ${bitrate} -c:a copy "${outputPath}"`
        );
        return outputPath;
    } catch (error) {
        throw new Error(`FFmpeg video conversion failed: ${error.message}. Ensure FFmpeg is installed.`);
    }
}

/**
 * Create ZIP archive
 */
async function createZipArchive(inputPath, outputPath) {
    const archiver = require('archiver');
    const output = fs.createWriteStream(outputPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    return new Promise((resolve, reject) => {
        output.on('close', () => resolve(outputPath));
        archive.on('error', reject);
        
        archive.pipe(output);
        archive.file(inputPath, { name: path.basename(inputPath) });
        archive.finalize();
    });
}

/**
 * Convert to Base64
 */
async function convertToBase64(inputPath, outputPath) {
    const buffer = fs.readFileSync(inputPath);
    const base64 = buffer.toString('base64');
    const mimeType = getMimeType(path.extname(inputPath));
    const dataUri = `data:${mimeType};base64,${base64}`;
    
    fs.writeFileSync(outputPath, dataUri, 'utf8');
    return outputPath;
}

// Helper functions
function isImageFormat(format) {
    return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'ico', 'avif', 'tiff', 'svg'].includes(format);
}

function isOfficeFormat(format) {
    return ['doc', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(format);
}

function isAudioFormat(format) {
    return ['mp3', 'wav', 'ogg', 'aac', 'm4a', 'flac', 'wma'].includes(format);
}

function isVideoFormat(format) {
    return ['mp4', 'webm', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'mpeg'].includes(format);
}

function jsonToCSV(jsonData) {
    const array = Array.isArray(jsonData) ? jsonData : [jsonData];
    const headers = Object.keys(array[0]);
    const csv = [
        headers.join(','),
        ...array.map(row => headers.map(h => JSON.stringify(row[h] || '')).join(','))
    ].join('\n');
    return csv;
}

function csvToJSON(csvData) {
    const lines = csvData.split('\n').filter(line => line.trim());
    const headers = lines[0].split(',').map(h => h.trim());
    return lines.slice(1).map(line => {
        const values = line.split(',');
        return headers.reduce((obj, header, index) => {
            obj[header] = values[index]?.trim() || '';
            return obj;
        }, {});
    });
}

function jsonToXML(obj, rootName = 'root') {
    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<${rootName}>`;
    
    for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'object' && !Array.isArray(value)) {
            xml += `\n  <${key}>${jsonToXML(value, key)}</${key}>`;
        } else if (Array.isArray(value)) {
            value.forEach(item => {
                xml += `\n  <${key}>${item}</${key}>`;
            });
        } else {
            xml += `\n  <${key}>${value}</${key}>`;
        }
    }
    
    xml += `\n</${rootName}>`;
    return xml;
}

function getMimeType(ext) {
    const mimeTypes = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.gif': 'image/gif',
        '.pdf': 'application/pdf',
        '.txt': 'text/plain',
        '.mp3': 'audio/mpeg',
        '.mp4': 'video/mp4',
        '.zip': 'application/zip'
    };
    return mimeTypes[ext] || 'application/octet-stream';
}

module.exports = { 
    convertFile,
    isImageFormat,
    isOfficeFormat,
    isAudioFormat,
    isVideoFormat
};
