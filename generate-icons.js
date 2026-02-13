#!/usr/bin/env node

const fs = require('fs');
const { createCanvas, loadImage } = require('canvas');

// SVG to PNG converter
async function svgToPng(svgPath, outputPath, size) {
  try {
    // Read SVG
    const svgBuffer = fs.readFileSync(svgPath);
    const svgString = svgBuffer.toString('utf-8');

    // Create a data URL
    const svgDataUrl = 'data:image/svg+xml;base64,' + Buffer.from(svgString).toString('base64');

    // Load image and render to canvas
    const image = await loadImage(svgDataUrl);
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');

    // Enable high-quality rendering
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Draw image
    ctx.drawImage(image, 0, 0, size, size);

    // Save as PNG
    const buffer = canvas.toBuffer('image/png');
    fs.writeFileSync(outputPath, buffer);

    console.log(`✓ Generated ${outputPath} (${size}x${size})`);
  } catch (error) {
    console.error(`✗ Failed to generate ${outputPath}:`, error.message);
  }
}

// Generate all sizes
async function generateAllIcons() {
  const sizes = [16, 32, 48, 128];
  const svgPath = './icon-source.svg';

  console.log('Generating enterprise icons...\n');

  for (const size of sizes) {
    await svgToPng(svgPath, `./icons/icon${size}.png`, size);
  }

  console.log('\n✓ All icons generated successfully!');
}

generateAllIcons().catch(console.error);
