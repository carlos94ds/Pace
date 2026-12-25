import sharp from 'sharp';

// Uploads may only be JPEG, PNG or WebP. Every other decoder (SVG, PDF, TIFF, …) is switched
// off, so a disguised file never reaches one.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: ['VipsForeignLoadJpegBuffer', 'VipsForeignLoadPngBuffer', 'VipsForeignLoadWebpBuffer'],
});

export { sharp };
