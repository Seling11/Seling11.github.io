function infiniteTravelTime(index) {
  const firstTravel = 3900;
  const travelStep = 8.22;
  const travel = firstTravel - index * travelStep;
  if (travel > 0) return travel;

  // Once subtracting another step would give a nonpositive duration, keep
  // increasing reciprocal travel time by the last valid speed increment.
  const lastPositiveIndex = Math.ceil(firstTravel / travelStep) - 1;
  const lastTravel = firstTravel - lastPositiveIndex * travelStep;
  const previousTravel = lastTravel + travelStep;
  const speedMultiplier = 1 + (index - lastPositiveIndex) * travelStep / previousTravel;
  return lastTravel / speedMultiplier;
}
