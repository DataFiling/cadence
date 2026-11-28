function fitBounds(bounds, workArea, preferred, minimum) {
  const width = Math.min(Math.max(Math.round(preferred.width), minimum.width), workArea.width);
  const height = Math.min(Math.max(Math.round(preferred.height), minimum.height), workArea.height);
  return {
    x: Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - width)),
    y: Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height)),
    width,
    height,
  };
}

module.exports = { fitBounds };
