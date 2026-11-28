function infiniteTravelTime(index) {
  const firstTravel = 3900;
  const travelStep = 8.22;
  const transitionIndex = 212;
  const transitionTravel = 2160;

  if (index <= transitionIndex) {
    return Math.max(transitionTravel, firstTravel - index * travelStep);
  }

  // Increase speed by a fixed step after tile 213 while keeping travel time positive.
  const speedMultiplier = 1 + (index - transitionIndex) * travelStep / transitionTravel;
  return transitionTravel / speedMultiplier;
}
