// What the customer says when the order arrives, for the results card and the
// phone: a line in Portuguese (with an English gloss) picked from how the
// delivery went: lost, ruined by its worst knock, late, quick, or perfect,
// in words that fit the cargo (a pizza turned calzone, açaí gone soup), a
// rush order on time or not, a climb up a favela. Plain data and a pure
// function; the pick is seeded by the order, so a result always gets the
// same line. Customers' names are invented.

const NAMES = [
  'Dona Célia', 'Seu Jorge', 'Marina', 'Thiago', 'Dona Lourdes', 'Rafa', 'Bia', 'Seu Antônio', 'Juliana', 'Pedro',
  'Tia Neide', 'Lucas', 'Carol', 'Dona Zezé', 'Gabriel', 'Fernanda', 'Seu Raimundo', 'Lari', 'Diego', 'Dona Glória',
]

const L = (pt, en) => ({ pt, en })

const LOST = [
  L('Cadê meu pedido?? 😡', 'Where is my order??'),
  L('Esperei uma hora e nada…', 'Waited an hour for nothing…'),
  L('Vou pedir reembolso. Absurdo.', "I'm asking for a refund. Ridiculous."),
  L('Desisti, vou fazer miojo. 🍜', "Gave up, I'll make instant noodles."),
]

/** Ruined, by the worst knock it took (and the cargo, where it matters). */
const RUINED = {
  'Hard lean': {
    pizza: [L('A pizza virou calzone 😩', 'The pizza turned into a calzone'), L('O recheio tá todo de um lado só…', 'All the topping slid to one side…')],
    any: [L('Tá tudo revirado aqui dentro…', "Everything's tipped over in here…")],
  },
  'Hard braking': {
    drinks: [L('Tá tudo derramado… 😤', "It's all spilled…"), L('Metade do suco ficou na sacola.', 'Half the juice ended up in the bag.')],
    any: [L('Freou com tudo, né? Tá tudo amassado.', 'Slammed the brakes, huh? It’s all squashed.')],
  },
  'Hard corner': {
    drinks: [L('A tampa abriu e molhou tudo 💦', 'The lid came off and soaked everything')],
    any: [L('Fez curva de corrida com meu pedido? 🙄', 'Took the corners like a race with my order?')],
  },
  'Hard landing': {
    groceries: [L('Os ovos… todos quebrados 🥚💔', 'The eggs… every one broken')],
    pizza: [L('A pizza grudou na tampa da caixa 😫', 'The pizza is stuck to the lid')],
    fragile: [L('Que pancada foi essa? Tá tudo esmagado…', 'What hit this? It’s all smashed…')],
    any: [L('Chegou tudo amassado…', 'It all arrived crushed…')],
  },
  'Wall scrape': {
    any: [L('A embalagem tá toda ralada…', 'The packaging is all scraped up…'), L('Arrastou na parede, foi? 😒', 'Dragged it along a wall, did you?')],
  },
  Pothole: {
    drinks: [L('Os buracos derramaram metade 😤', 'The potholes spilled half of it')],
    groceries: [L('Buraco atrás de buraco… os ovos não aguentaram 🥚', 'Pothole after pothole… the eggs gave up')],
    pizza: [L('A pizza pulou dentro da caixa a viagem toda 😩', 'The pizza bounced around the box the whole way')],
    any: [L('Passou em todos os buracos da rua, né? 😩', 'Hit every pothole on the street, huh?'), L('Chacoalhou tanto que desmontou tudo…', 'Shook so much it all fell apart…')],
  },
  Crash: {
    pizza: [L('A pizza tá colada na lateral da caixa… caiu, né? 😩', 'The pizza is stuck to the side of the box… you fell, right?')],
    drinks: [L('Chegou só a sacola molhada 💦', 'Only the soaked bag arrived')],
    groceries: [L('Que tombo foi esse? Os ovos viraram omelete 🍳', 'What a fall! The eggs turned into an omelette')],
    fragile: [L('Caiu da moto, né? Tá em pedaços…', 'Fell off the bike, right? It’s in pieces…')],
    any: [L('Você tá bem? Porque meu pedido não tá… 🤕', 'Are you okay? Because my order isn’t…'), L('Levou um tombo com meu pedido, hein?', 'Took a tumble with my order, huh?')],
  },
  Melting: {
    frozen: [L('Virou sopa de açaí 🫠', 'It turned into açaí soup'), L('O sorvete chegou líquido…', 'The ice cream arrived as a liquid…')],
    any: [L('Chegou tudo derretido…', 'It all arrived melted…')],
  },
}
const RUINED_ANY = [L('Tá tudo destruído… 😩', "It's all wrecked…"), L('Isso não dá nem pra comer.', 'This isn’t even edible.')]

/** Perfect and quick, in words for the cargo. */
const PERFECT = {
  fragile: [L('Chegou quentinho! 🔥', 'Arrived nice and hot!'), L('Parece que saiu da cozinha agora! 😋', 'Like it just left the kitchen!')],
  pizza: [L('Pizza perfeita, nem um pedacinho fora do lugar! 🍕', 'Perfect pizza, not a slice out of place!'), L('Quentinha e inteira, valeu! 🍕', 'Hot and in one piece, thanks!')],
  drinks: [L('Nem uma gota derramada! 🥤', 'Not a drop spilled!'), L('Geladinho, do jeito que eu gosto! 🧊', 'Ice cold, just how I like it!')],
  frozen: [L('Açaí chegou geladinho! 🍧', 'The açaí arrived nice and cold!'), L('Nem começou a derreter, show! 🍨', "Hadn't even started melting, awesome!")],
  groceries: [L('Tudo inteirinho, até os ovos! 🥚', 'All in one piece, even the eggs!')],
  parcel: [L('Rapidinho, valeu demais! 💊', 'Super quick, thanks so much!')],
}
const PERFECT_ANY = [L('Voou, hein? Valeu, parceiro! 🏍️', 'You flew, huh? Thanks, mate!'), L('Nota 10! ⭐', 'Ten out of ten!'), L('Melhor entregador do Rio! 🙌', 'Best courier in Rio!')]
const RUSH_ON_TIME = [L('Bem na hora! Salvou meu almoço 🙌', 'Right on time! You saved my lunch'), L('Urgente e chegou voando, valeu! ⚡', 'Urgent and it came flying, thanks!')]
const FAVELA_GOOD = [L('Subiu o morro todo! Valeu, irmão 🙏', 'Rode all the way up the hill! Thanks, brother'), L('Ladeira braba, hein? Chegou certinho! 💪', 'Tough climb, huh? Arrived just right!')]

const GOOD = [L('Tudo certo, obrigado! 👍', 'All good, thanks!'), L('Chegou bem, valeu!', 'Arrived fine, cheers!'), L('Show, brigadão! 😊', 'Great, thanks a lot!')]
/** Arrived fine but late, in words for the cargo. */
const LATE = {
  pizza: [L('A pizza chegou meio fria…', 'The pizza arrived a bit cold…')],
  fragile: [L('Esfriou um pouco, mas tudo bem.', 'It cooled down a bit, but fine.')],
  frozen: [L('O sorvete tá meio mole…', 'The ice cream is a bit soft…')],
  drinks: [L('O gelo já derreteu, mas valeu.', 'The ice has melted, but thanks.')],
}
const LATE_ANY = [L('Demorou, mas chegou certinho.', 'Took a while, but it arrived fine.'), L('Tava com fome já… mas tá ótimo.', 'I was starving… but it’s great.')]
const RUSH_LATE = [L('Era urgente, né… 😕', 'It was urgent, you know…')]
const MEH = [L('Mais ou menos…', 'So-so…'), L('Dava pra ser melhor.', 'Could have been better.'), L('Hmm, chegou, né.', 'Well, it arrived.')]

/** A string hashed to 0..1, for picking. */
function unit(s) {
  let h = 0x811c9dc5
  for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) }
  return (h >>> 0) / 4294967296
}
const pick = (list, seed, salt) => list[Math.floor(unit(`${seed}:${salt}`) * list.length)]

/**
 * The customer's reaction to a result: { pt, en, name, mood }, mood one of
 * 'love', 'happy', 'meh', 'upset', 'angry' (the card's colour and face).
 */
export function customerReaction(result) {
  const offer = result.offer || {}
  const seed = `${offer.id}:${Math.round((result.time || 0) * 10)}`
  const name = pick(NAMES, seed, 'name')
  const cargo = offer.cargo
  const say = (line, mood) => ({ ...line, name, mood })
  if (!result.ok) return say(pick(LOST, seed, 'lost'), 'angry')
  const late = result.time > result.par
  const worst = [...(result.events || [])].sort((a, b) => b.amount - a.amount)[0]
  if (result.condition < 0.6) {
    const byKnock = worst && RUINED[worst.what]
    const lines = byKnock ? byKnock[cargo] || byKnock.any : RUINED_ANY
    return say(pick(lines, seed, 'ruined'), result.condition < 0.3 ? 'angry' : 'upset')
  }
  if (result.rush && late) return say(pick(RUSH_LATE, seed, 'rushlate'), 'meh')
  if (result.condition >= 0.9 && !late) {
    if (result.rush) return say(pick(RUSH_ON_TIME, seed, 'rush'), 'love')
    if (offer.dropoff?.favela && unit(`${seed}:hill`) < 0.6) return say(pick(FAVELA_GOOD, seed, 'hill'), 'love')
    if (result.stars >= 5) return say(pick([...(PERFECT[cargo] || []), ...PERFECT_ANY], seed, 'perfect'), 'love')
    return say(pick(GOOD, seed, 'good'), 'happy')
  }
  if (late && result.condition >= 0.75) return say(pick([...(LATE[cargo] || []), ...LATE_ANY], seed, 'late'), 'meh')
  if (result.stars >= 4) return say(pick(GOOD, seed, 'good'), 'happy')
  return say(pick(MEH, seed, 'meh'), 'meh')
}
