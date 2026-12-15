// P2 needs tick. input: { units: [{hunger, thirst, energy, hp}], rates: {hunger, thirst, energy, starve} }
// Each need drops by its rate, never below 0. A unit whose hunger is 0 after the drop loses hp.
function drop(value, rate) {
  return max(value - rate, 0);
}

function main(input) {
  const rates = input.rates;
  const out = [];
  for (const unit of input.units) {
    const hunger = drop(unit.hunger, rates.hunger);
    const thirst = drop(unit.thirst, rates.thirst);
    const energy = drop(unit.energy, rates.energy);
    let hp = unit.hp;
    if (hunger === 0) {
      hp = drop(hp, rates.starve);
    }
    push(out, { hunger: hunger, thirst: thirst, energy: energy, hp: hp });
  }
  return out;
}
