const MODES = new Set(['cover', 'contain', 'stretch']);

export function computeDrawPlan(width, height, size, mode) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('width and height must be positive numbers');
  }
  if (!Number.isFinite(size) || size <= 0) {
    throw new Error('size must be a positive number');
  }
  if (!MODES.has(mode)) {
    throw new Error(`mode must be one of: ${[...MODES].join(', ')}`);
  }
  if (mode === 'stretch') {
    return { sx: 0, sy: 0, sw: width, sh: height, dx: 0, dy: 0, dw: size, dh: size };
  }
  if (mode === 'cover') {
    if (width >= height) {
      const crop = height;
      return {
        sx: (width - crop) / 2,
        sy: 0,
        sw: crop,
        sh: crop,
        dx: 0,
        dy: 0,
        dw: size,
        dh: size,
      };
    }
    const crop = width;
    return {
      sx: 0,
      sy: (height - crop) / 2,
      sw: crop,
      sh: crop,
      dx: 0,
      dy: 0,
      dw: size,
      dh: size,
    };
  }
  if (width >= height) {
    const dh = (size * height) / width;
    return {
      sx: 0,
      sy: 0,
      sw: width,
      sh: height,
      dx: 0,
      dy: (size - dh) / 2,
      dw: size,
      dh,
    };
  }
  const dw = (size * width) / height;
  return {
    sx: 0,
    sy: 0,
    sw: width,
    sh: height,
    dx: (size - dw) / 2,
    dy: 0,
    dw,
    dh: size,
  };
}
