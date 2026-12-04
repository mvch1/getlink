/* Contenu des jeux (embarqué dans l'appli : aucun réseau nécessaire). */
(() => {
  const b = (fr, en = fr) => ({ fr, en });

  /* Quiz : q = question, a = réponses, c = index de la bonne réponse, f = anecdote */
  window.QUIZ = [
    // ---------- Enfants ----------
    { level: 'kids', q: b('Combien de temps dure la traversée sous la Manche ?', 'How long does the crossing under the Channel take?'),
      a: [b('35 minutes'), b('3 heures', '3 hours'), b('5 minutes'), b('2 jours', '2 days')], c: 0,
      f: b('À peine plus long qu’un dessin animé !', 'Not much longer than a cartoon!') },
    { level: 'kids', q: b('En Angleterre, les voitures roulent…', 'In England, cars drive…'),
      a: [b('à gauche', 'on the left'), b('à droite', 'on the right'), b('sur le toit', 'on the roof'), b('sous l’eau', 'underwater')], c: 0,
      f: b('Attention en sortant de la navette !', 'Be careful when you leave the shuttle!') },
    { level: 'kids', q: b('Quel mot anglais veut dire « chien » ?', 'Which French word means “dog”?'),
      a: [b('dog', 'chien'), b('cat', 'chat'), b('horse', 'cheval'), b('fish', 'poisson')], c: 0,
      f: b('Dog = chien. Woof woof ! 🐶', 'Chien = dog. Ouaf ouaf! 🐶') },
    { level: 'kids', q: b('Qu’y a-t-il au-dessus du tunnel ?', 'What is above the tunnel?'),
      a: [b('La mer', 'The sea'), b('Une forêt', 'A forest'), b('Une autoroute', 'A motorway'), b('Un volcan', 'A volcano')], c: 0,
      f: b('La Manche ! Des bateaux passent juste au-dessus de vous 🚢', 'The Channel! Ships are sailing right above you 🚢') },
    { level: 'kids', q: b('Avec quel argent paie-t-on au Royaume-Uni ?', 'What money do people use in the UK?'),
      a: [b('La livre sterling (£)', 'The pound sterling (£)'), b('L’euro (€)', 'The euro (€)'), b('Le dollar ($)', 'The dollar ($)'), b('Des coquillages', 'Seashells')], c: 0,
      f: b('On dit « pound » : £', 'In French it is called « la livre » : £') },
    { level: 'kids', q: b('Quelle est la capitale du Royaume-Uni ?', 'What is the capital of the United Kingdom?'),
      a: [b('Londres', 'London'), b('Paris'), b('Calais'), b('Rome')], c: 0,
      f: b('Londres est à environ 1 h 30 de route de Folkestone.', 'London is about 1.5 hours’ drive from Folkestone.') },
    { level: 'kids', q: b('Quelles sont les couleurs du drapeau britannique ?', 'What colours is the British flag?'),
      a: [b('Bleu, blanc, rouge', 'Blue, white, red'), b('Vert et jaune', 'Green and yellow'), b('Noir et orange', 'Black and orange'), b('Rose et violet', 'Pink and purple')], c: 0,
      f: b('Les mêmes couleurs que le drapeau français ! 🇫🇷🇬🇧', 'The same colours as the French flag! 🇫🇷🇬🇧') },
    { level: 'kids', q: b('Comment dit-on « bonjour » en anglais ?', 'How do you say “hello” in French?'),
      a: [b('Hello', 'Bonjour'), b('Goodbye', 'Au revoir'), b('Thank you', 'Merci'), b('Please', 'S’il vous plaît')], c: 0,
      f: b('Hello ! Et pour dire merci : « Thank you ».', 'Bonjour! And to say thank you: « Merci ».') },
    { level: 'kids', q: b('Quel animal est le symbole de l’Angleterre ?', 'Which animal is the symbol of England?'),
      a: [b('Le lion', 'The lion'), b('Le kangourou', 'The kangaroo'), b('La girafe', 'The giraffe'), b('Le pingouin', 'The penguin')], c: 0,
      f: b('On voit des lions sur les armoiries royales 🦁', 'Lions appear on the royal coat of arms 🦁') },

    // ---------- Ados & adultes ----------
    { level: 'all', q: b('Quelle est la longueur du tunnel sous la Manche ?', 'How long is the Channel Tunnel?'),
      a: [b('Environ 50 km', 'About 50 km'), b('Environ 5 km', 'About 5 km'), b('Environ 500 km', 'About 500 km'), b('Environ 15 km', 'About 15 km')], c: 0,
      f: b('50,45 km, dont environ 38 km sous la mer : la plus longue section sous-marine du monde.', '50.45 km, about 38 km of it under the sea: the longest undersea section in the world.') },
    { level: 'all', q: b('En quelle année le tunnel a-t-il été inauguré ?', 'In which year was the tunnel opened?'),
      a: [b('1994'), b('1969'), b('2004'), b('1984')], c: 0,
      f: b('Le 6 mai 1994, par la reine Elizabeth II et François Mitterrand.', 'On 6 May 1994, by Queen Elizabeth II and François Mitterrand.') },
    { level: 'all', q: b('Combien de tunnels y a-t-il en réalité ?', 'How many tunnels are there actually?'),
      a: [b('3'), b('1'), b('2'), b('6')], c: 0,
      f: b('2 tunnels ferroviaires + 1 tunnel de service au milieu, pour la maintenance et la sécurité.', '2 rail tunnels + 1 service tunnel in the middle, for maintenance and safety.') },
    { level: 'all', q: b('À quelle profondeur maximale passe le tunnel ?', 'How deep does the tunnel go at its lowest point?'),
      a: [b('≈ 75 m sous le niveau de la mer', '≈ 75 m below sea level'), b('≈ 7 m', '≈ 7 m'), b('≈ 750 m', '≈ 750 m'), b('≈ 2 km', '≈ 2 km')], c: 0,
      f: b('Le tunnel est creusé dans une couche de craie, sous le fond de la mer.', 'The tunnel was dug through a layer of chalk beneath the seabed.') },
    { level: 'all', q: b('Quand il est 14 h à Calais, quelle heure est-il à Folkestone ?', 'When it is 2 pm in Calais, what time is it in Folkestone?'),
      a: [b('13 h', '1 pm'), b('14 h', '2 pm'), b('15 h', '3 pm'), b('2 h du matin', '2 am')], c: 0,
      f: b('Le Royaume-Uni a 1 heure de moins que la France.', 'The UK is 1 hour behind France.') },
    { level: 'all', q: b('À quelle vitesse maximale roule la navette ?', 'What is the shuttle’s top speed?'),
      a: [b('140 km/h'), b('40 km/h'), b('300 km/h'), b('1 000 km/h', '1,000 km/h')], c: 0,
      f: b('Jusqu’à 140 km/h : 35 minutes de quai à quai.', 'Up to 140 km/h: 35 minutes platform to platform.') },
    { level: 'all', q: b('Combien de camions traversent le tunnel en navette chaque année ?', 'How many lorries cross the tunnel by shuttle every year?'),
      a: [b('Plus d’1 million', 'Over 1 million'), b('Environ 1 000', 'About 1,000'), b('Environ 10 000', 'About 10,000'), b('Environ 1 milliard', 'About 1 billion')], c: 0,
      f: b('Environ 1,16 million de camions par an !', 'About 1.16 million lorries per year!') },
    { level: 'all', q: b('En quelle année les tunneliers français et britanniques se sont-ils rejoints ?', 'In which year did the French and British tunnellers meet?'),
      a: [b('1990'), b('1994'), b('1975'), b('2001')], c: 0,
      f: b('Le 1er décembre 1990, les ouvriers se sont serré la main sous la Manche !', 'On 1 December 1990, workers shook hands under the Channel!') },
    { level: 'all', q: b('Que transporte la navette dans laquelle vous êtes ?', 'What does the shuttle you are in carry?'),
      a: [b('Des véhicules et leurs passagers', 'Vehicles and their passengers'), b('Uniquement des piétons', 'Only pedestrians'), b('Des avions', 'Planes'), b('Des bateaux', 'Boats')], c: 0,
      f: b('Vous restez avec votre voiture pendant toute la traversée.', 'You stay with your car for the whole crossing.') }
  ];

  /* Défi bilingue : mots à traduire */
  window.WORDS = [
    { e: '🐶', fr: 'chien', en: 'dog' },
    { e: '🐱', fr: 'chat', en: 'cat' },
    { e: '🍎', fr: 'pomme', en: 'apple' },
    { e: '🌊', fr: 'mer', en: 'sea' },
    { e: '🚗', fr: 'voiture', en: 'car' },
    { e: '🌉', fr: 'pont', en: 'bridge' },
    { e: '🐟', fr: 'poisson', en: 'fish' },
    { e: '☀️', fr: 'soleil', en: 'sun' },
    { e: '🏠', fr: 'maison', en: 'house' },
    { e: '🍞', fr: 'pain', en: 'bread' },
    { e: '🧀', fr: 'fromage', en: 'cheese' },
    { e: '🌧️', fr: 'pluie', en: 'rain' },
    { e: '⭐', fr: 'étoile', en: 'star' },
    { e: '🐴', fr: 'cheval', en: 'horse' },
    { e: '📖', fr: 'livre', en: 'book' },
    { e: '🔑', fr: 'clé', en: 'key' },
    { e: '🌙', fr: 'lune', en: 'moon' },
    { e: '👑', fr: 'roi', en: 'king' },
    { e: '🏰', fr: 'château', en: 'castle' },
    { e: '🥛', fr: 'lait', en: 'milk' },
    { e: '🚢', fr: 'bateau', en: 'boat' },
    { e: '🌳', fr: 'arbre', en: 'tree' }
  ];

  /* Chasse au trésor */
  window.HUNT = [
    { e: '🔴', t: b('Un objet rouge', 'Something red') },
    { e: '👓', t: b('Quelqu’un qui porte des lunettes', 'Someone wearing glasses') },
    { e: '🪧', t: b('Un panneau écrit en anglais', 'A sign written in English') },
    { e: '🚙', t: b('Une voiture blanche', 'A white car') },
    { e: '🔢', t: b('Le numéro de votre wagon', 'Your carriage number') },
    { e: '🦺', t: b('Un membre du personnel en gilet', 'A staff member in a vest') },
    { e: '🅱️', t: b('Un objet qui commence par « B »', 'Something starting with “B”') },
    { e: '💡', t: b('Une lumière du tunnel par la fenêtre', 'A tunnel light through the window') }
  ];
})();
