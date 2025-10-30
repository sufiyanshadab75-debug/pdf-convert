const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const filesSection = document.getElementById('filesSection');
const filesList = document.getElementById('filesList');
const formatSelect = document.getElementById('formatSelect');
const convertBtn = document.getElementById('convertBtn');
const resultSection = document.getElementById('resultSection');
const downloadBtn = document.getElementById('downloadBtn');
const resetBtn = document.getElementById('resetBtn');

let selectedFiles = [];
let convertedBlob = null;

// Upload area click
uploadArea.addEventListener('click', () => {
    fileInput.click();
});

// File selection
fileInput.addEventListener('change', (e) => {
    handleFiles(Array.from(e.target.files));
});

// Drag and drop
uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
});

uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('dragover');
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    handleFiles(Array.from(e.dataTransfer.files));
});

function handleFiles(files) {
    selectedFiles = files;
    displayFiles();
    filesSection.style.display = 'block';
}

function displayFiles() {
    filesList.innerHTML = '';
    selectedFiles.forEach((file, index) => {
        const fileItem = document.createElement('div');
        fileItem.className = 'file-item';
        
        const ext = file.name.split('.').pop().toUpperCase();
        
        fileItem.innerHTML = `
            <div class="file-info">
                <div class="file-icon">${ext}</div>
                <div class="file-details">
                    <h4>${file.name}</h4>
                    <span class="file-size">${formatFileSize(file.size)}</span>
                </div>
            </div>
            <button class="remove-file" onclick="removeFile(${index})">Remove</button>
        `;
        filesList.appendChild(fileItem);
    });
}

function removeFile(index) {
    selectedFiles.splice(index, 1);
    if (selectedFiles.length === 0) {
        filesSection.style.display = 'none';
    } else {
        displayFiles();
    }
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

// Conversion
convertBtn.addEventListener('click', async () => {
    const format = formatSelect.value;
    
    if (selectedFiles.length === 0) {
        alert('Please select files first');
        return;
    }

    convertBtn.disabled = true;
    convertBtn.textContent = 'Converting...';

    try {
        if (format === 'pdf') {
            await convertImagesToPDF();
        } else {
            await convertImage(format);
        }
        
        filesSection.style.display = 'none';
        resultSection.style.display = 'block';
        
    } catch (error) {
        console.error('Conversion error:', error);
        alert('Conversion failed: ' + error.message);
    } finally {
        convertBtn.disabled = false;
        convertBtn.textContent = 'Convert Now';
    }
});

async function convertImagesToPDF() {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF();
    let firstPage = true;

    for (const file of selectedFiles) {
        const imgData = await readFileAsDataURL(file);
        
        if (!firstPage) {
            pdf.addPage();
        }
        firstPage = false;

        const img = new Image();
        await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = imgData;
        });

        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        
        let imgWidth = pageWidth - 20;
        let imgHeight = (img.height * imgWidth) / img.width;
        
        if (imgHeight > pageHeight - 20) {
            imgHeight = pageHeight - 20;
            imgWidth = (img.width * imgHeight) / img.height;
        }

        const x = (pageWidth - imgWidth) / 2;
        const y = (pageHeight - imgHeight) / 2;

        pdf.addImage(imgData, 'JPEG', x, y, imgWidth, imgHeight);
    }

    convertedBlob = pdf.output('blob');
}

async function convertImage(format) {
    if (selectedFiles.length > 1) {
        alert('Please select only one image for format conversion');
        return;
    }

    const file = selectedFiles[0];
    const imgData = await readFileAsDataURL(file);

    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);

            canvas.toBlob((blob) => {
                convertedBlob = blob;
                resolve();
            }, `image/${format}`, 0.95);
        };
        img.onerror = reject;
        img.src = imgData;
    });
}

function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// Download
downloadBtn.addEventListener('click', () => {
    if (!convertedBlob) {
        alert('No file to download');
        return;
    }

    const format = formatSelect.value;
    const url = URL.createObjectURL(convertedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `converted_file.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
});

// Reset
resetBtn.addEventListener('click', () => {
    selectedFiles = [];
    convertedBlob = null;
    fileInput.value = '';
    resultSection.style.display = 'none';
    filesSection.style.display = 'none';
});
