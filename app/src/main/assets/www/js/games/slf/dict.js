// Eingebautes Wörterbuch für Stadt Land Fluss: zehn Kategorien, je Buchstabe sortiert von häufig zu selten.
// Umlaute zählen für ihren Grundbuchstaben (Äpfel → A, Österreich → O, Übersetzer → U).
// Die Bots nutzen die Reihenfolge: Leichte nehmen die ersten Einträge, Schwere auch seltenere.
import { normalize } from './text.js';

const RAW = {
  Stadt: `
A: Augsburg, Aachen, Amsterdam, Athen, Altona, Ankara, Aschaffenburg, Ahlen, Alexandria, Annaberg
B: Berlin, Bremen, Bonn, Barcelona, Bielefeld, Bochum, Budapest, Brüssel, Bukarest, Bamberg, Bayreuth
C: Chemnitz, Cottbus, Celle, Coburg, Cuxhaven, Canberra, Chicago
D: Dresden, Düsseldorf, Dortmund, Duisburg, Darmstadt, Dublin, Delmenhorst, Detmold, Düren
E: Essen, Erfurt, Erlangen, Emden, Eisenach, Esslingen, Eberswalde, Eschwege
F: Frankfurt, Freiburg, Flensburg, Florenz, Fulda, Friedrichshafen, Forchheim, Fürth
G: Göttingen, Gera, Gelsenkirchen, Genf, Gießen, Görlitz, Gütersloh, Greifswald
H: Hamburg, Hannover, Heidelberg, Halle, Hagen, Hamm, Helsinki, Heilbronn, Hildesheim, Hof
I: Ingolstadt, Istanbul, Iserlohn, Innsbruck, Idar-Oberstein, Ilmenau
J: Jena, Jerusalem, Johannesburg, Jülich, Jakarta, Jever
K: Köln, Kiel, Karlsruhe, Kassel, Koblenz, Konstanz, Krefeld, Kopenhagen, Kairo, Kempten, Kaiserslautern
L: Leipzig, Lübeck, London, Lissabon, Leverkusen, Ludwigshafen, Landshut, Lima, Lüneburg, Lörrach
M: München, Mainz, Magdeburg, Mannheim, Madrid, Mailand, Moskau, Münster, Marburg, Memmingen
N: Nürnberg, Neuss, Neapel, New York, Nizza, Nordhausen, Neubrandenburg, Nairobi, Neumünster
O: Oldenburg, Osnabrück, Offenbach, Oslo, Oberhausen, Ottawa, Oberstdorf, Offenburg
P: Paris, Potsdam, Passau, Prag, Paderborn, Pforzheim, Peking, Plauen, Pirna, Pirmasens
Q: Quedlinburg, Quito, Quakenbrück
R: Rostock, Regensburg, Rom, Reutlingen, Recklinghausen, Remscheid, Riga, Rio de Janeiro, Rosenheim, Rüsselsheim
S: Stuttgart, Saarbrücken, Schwerin, Salzburg, Stockholm, Solingen, Siegen, Sydney, Straßburg, Speyer, Stralsund
T: Trier, Tübingen, Tokio, Toulouse, Turin, Tunis, Tallinn, Traunstein, Tuttlingen
U: Ulm, Unna, Uelzen, Utrecht, Uppsala, Ulan Bator
V: Venedig, Villingen-Schwenningen, Verden, Valencia, Vilnius, Vaduz, Velbert
W: Wien, Wiesbaden, Würzburg, Wuppertal, Weimar, Wolfsburg, Warschau, Washington, Worms, Witten, Wismar
X: Xanten, Xiamen
Y: Yokohama, Yaoundé, Yalta
Z: Zürich, Zwickau, Zagreb, Zittau, Zweibrücken, Zeitz, Zossen
`,
  Land: `
A: Argentinien, Australien, Ägypten, Afghanistan, Albanien, Algerien, Angola, Armenien, Aserbaidschan, Andorra, Äthiopien, Äquatorialguinea
B: Belgien, Brasilien, Bulgarien, Bolivien, Bangladesch, Bosnien-Herzegowina, Botswana, Belarus, Bhutan
C: China, Chile, Costa Rica
D: Deutschland, Dänemark, Dominica, Dschibuti, Dominikanische Republik
E: Ecuador, Estland, England, Eritrea, El Salvador, Elfenbeinküste, Eswatini
F: Frankreich, Finnland, Fidschi
G: Griechenland, Großbritannien, Ghana, Georgien, Guatemala, Guinea, Gabun, Gambia
H: Honduras, Haiti
I: Italien, Indien, Irland, Island, Indonesien, Iran, Irak, Israel
J: Japan, Jamaika, Jordanien, Jemen
K: Kanada, Kenia, Kolumbien, Kroatien, Kuba, Katar, Kasachstan, Kamerun, Kuwait, Kambodscha, Kirgisistan
L: Lettland, Litauen, Libanon, Luxemburg, Libyen, Liechtenstein, Laos, Lesotho, Liberia
M: Mexiko, Marokko, Malta, Mongolei, Malaysia, Mali, Madagaskar, Moldau, Montenegro, Myanmar
N: Norwegen, Niederlande, Neuseeland, Nepal, Nigeria, Nicaragua, Namibia, Niger
O: Österreich, Oman, Osttimor
P: Polen, Portugal, Peru, Paraguay, Pakistan, Panama, Philippinen
R: Russland, Rumänien, Ruanda
S: Spanien, Schweden, Schweiz, Serbien, Slowakei, Slowenien, Südafrika, Syrien, Saudi-Arabien, Senegal, Somalia, Singapur, Simbabwe, Sudan, Sambia
T: Türkei, Tschechien, Thailand, Tunesien, Tansania, Tonga, Tschad, Togo, Trinidad und Tobago
U: Ungarn, Ukraine, Uruguay, Uganda, Usbekistan
V: Venezuela, Vietnam, Vatikanstadt, Vanuatu, Vereinigte Staaten, Vereinigtes Königreich
W: Weißrussland, Wales
Z: Zypern, Zentralafrikanische Republik
`,
  Fluss: `
A: Aare, Alster, Amazonas, Aller, Altmühl, Ahr, Amur, Arno
B: Bode, Brahmaputra, Brenz, Bille, Bug
C: Colorado, Columbia, Clyde
D: Donau, Dnjepr, Don, Drau, Dordogne, Dreisam
E: Elbe, Ems, Eder, Elster, Euphrat, Ebro, Eger, Eisack, Erft
F: Fulda, Fils, Fuhse
G: Ganges, Garonne, Gera, Glan
H: Havel, Hase, Hunte, Hudson, Hwangho
I: Inn, Isar, Ilm, Iller, Ill, Indus, Irtysch, Irrawaddy
J: Jagst, Jordan, Jenissei, Jangtsekiang
K: Kinzig, Kocher, Kongo, Kyll, Kander
L: Lahn, Lech, Leine, Lippe, Loire, Lena, Lenne, Lauter, Limmat
M: Main, Mosel, Mulde, Murg, Marne, Mississippi, Moldau, Maas, Memel, Missouri, Mur, Mekong
N: Neckar, Nahe, Nil, Neiße, Nidda, Niger, Narew
O: Oder, Oste, Ohre, Orinoco, Ob, Oka, Ouse, Oise
P: Pegnitz, Po, Pader, Peene, Pregel, Prüm
Q: Queich, Queis
R: Rhein, Ruhr, Rhône, Regen, Rems, Rur, Rednitz, Rio Grande
S: Saale, Saar, Spree, Sieg, Seine, Salzach, Save, Sambesi, Schussen
T: Themse, Tiber, Tauber, Traun, Trave, Tajo, Theiß, Tigris, Tarn
U: Unstrut, Uecker, Ural, Uruguay
V: Vils, Vechte
W: Weser, Werra, Wupper, Wutach, Weichsel, Wolga, Warnow, Wertach, Würm, Wipper, Wiese
Y: Yukon, Yarra
Z: Zusam, Zschopau, Zwickauer Mulde
`,
  Name: `
A: Anna, Alexander, Anja, Andreas, Antje, Albert, Alina, Arne, Anton, Astrid
B: Ben, Birgit, Bernd, Barbara, Bastian, Britta, Benjamin, Bruno, Berta
C: Christian, Christina, Claudia, Carla, Clemens, Cornelia, Carsten, Cem, Clara, Charlotte
D: David, Daniel, Dennis, Diana, Dieter, Doris, Dominik, Dorothea
E: Emma, Erik, Eva, Elias, Emil, Elke, Elena, Ernst, Eric
F: Felix, Franz, Frank, Fabian, Franziska, Frieda, Fritz, Florian, Fiona
G: Georg, Gabi, Greta, Gustav, Gisela, Gerd, Günter, Gina, Gregor
H: Hans, Hannah, Henry, Helga, Hanna, Heike, Hugo, Heinz, Hermann, Hannes
I: Ina, Ines, Ida, Ingo, Ilse, Isabell, Ivan, Ingrid, Igor
J: Jan, Julia, Jonas, Jana, Jens, Johanna, Jakob, Jessica, Joachim, Jule
K: Klaus, Katharina, Karl, Kevin, Kai, Karin, Kim, Konrad, Kerstin, Kathrin
L: Lena, Lukas, Laura, Leon, Lisa, Linda, Ludwig, Lara, Lotte, Lothar
M: Max, Maria, Michael, Markus, Martin, Mia, Monika, Moritz, Maike, Marie
N: Nina, Niklas, Nico, Nadine, Norbert, Nora, Nele, Noah, Nils
O: Oliver, Olaf, Otto, Olga, Oskar, Ole, Ottilie, Omar
P: Peter, Paul, Petra, Paula, Patrick, Philipp, Pia, Pascal, Paulina
Q: Quirin, Quentin, Quinn
R: Robert, Rolf, Ralf, Rebecca, Ruth, Rita, Rainer, Romy, Rosa, Ronja
S: Sabine, Sarah, Stefan, Sophie, Simon, Susanne, Sven, Sandra, Svenja, Sebastian
T: Thomas, Tim, Tina, Tobias, Tanja, Thorsten, Theresa, Torben, Tom, Timo
U: Ulrich, Ute, Uwe, Ursula, Ulla, Udo, Ulf, Ulrike
V: Viktor, Vera, Volker, Vanessa, Valentin, Verena, Veronika, Vincent
W: Walter, Werner, Wolfgang, Wilhelm, Wiebke, Willi, Waltraud, Wanda
X: Xaver, Xenia, Xander
Y: Yvonne, Yannick, Yusuf, Yasmin, Yara, Yves
Z: Zoe, Zora, Zacharias, Zeynep, Zita
`,
  Tier: `
A: Affe, Ameise, Adler, Aal, Amsel, Antilope, Alpaka, Albatros, Axolotl, Ameisenbär
B: Bär, Biene, Biber, Büffel, Bussard, Barsch, Bachstelze, Blauwal, Bison, Buntspecht, Bisamratte
C: Chamäleon, Chinchilla, Collie, Cobra
D: Dachs, Delfin, Dackel, Dromedar, Drossel, Dingo, Dohle, Dorsch, Dogge
E: Elefant, Esel, Eule, Eichhörnchen, Eisbär, Ente, Echse, Eidechse, Elch, Eisvogel, Erdmännchen
F: Fuchs, Fisch, Frosch, Fledermaus, Flamingo, Forelle, Fliege, Falke, Fasan, Flusspferd, Fink
G: Giraffe, Gans, Gorilla, Gepard, Gämse, Grille, Gazelle, Gecko, Geier, Goldfisch, Gürteltier, Grizzly
H: Hund, Hase, Hirsch, Huhn, Hamster, Hai, Hummer, Hecht, Hyäne, Hummel, Heuschrecke, Habicht, Hering
I: Igel, Iltis, Ibis, Impala, Insekt
J: Jaguar, Jagdhund, Junikäfer, Jakobsmuschel
K: Katze, Kuh, Kamel, Känguru, Krokodil, Kaninchen, Krake, Koala, Kröte, Kolibri, Kranich, Karpfen, Kuckuck
L: Löwe, Luchs, Leopard, Libelle, Lama, Lachs, Laus, Leguan, Lemming, Lerche, Languste
M: Maus, Maulwurf, Marder, Möwe, Mücke, Murmeltier, Meerschweinchen, Marienkäfer, Molch, Muschel, Mammut
N: Nashorn, Nilpferd, Nachtigall, Natter, Nutria, Nerz, Narwal, Nandu
O: Otter, Ochse, Orang-Utan, Orca, Opossum, Ozelot, Oktopus, Ohrwurm, Okapi, Oryx
P: Pferd, Pinguin, Papagei, Panda, Puma, Pfau, Pelikan, Panther, Pavian, Pudel, Pottwal
Q: Qualle, Quokka, Quastenflosser, Quetzal
R: Reh, Ratte, Rabe, Rind, Rotkehlchen, Robbe, Rentier, Raupe, Rochen, Rotfuchs, Regenwurm
S: Schwein, Schaf, Schlange, Schmetterling, Storch, Spinne, Seehund, Schildkröte, Sperling, Schwan, Salamander, Seestern, Skorpion, Specht
T: Tiger, Taube, Tukan, Tintenfisch, Thunfisch, Tapir, Truthahn, Turmfalke, Tausendfüßler
U: Uhu, Unke, Uferschnepfe
V: Vogel, Viper, Vogelspinne, Vielfraß, Vampirfledermaus
W: Wolf, Wal, Wildschwein, Wiesel, Wespe, Wurm, Wombat, Waschbär, Walross, Wellensittich, Warzenschwein, Wiedehopf
X: Xerus, Xenopus
Y: Yak, Yorkshire Terrier
Z: Zebra, Ziege, Zecke, Zander, Zaunkönig, Zitteraal
`,
  Beruf: `
A: Arzt, Ärztin, Anwalt, Architekt, Apotheker, Automechaniker, Altenpfleger, Anstreicher, Astronaut, Archäologe, Augenoptiker
B: Bäcker, Busfahrer, Bauer, Bankkaufmann, Bürokaufmann, Bibliothekar, Bauarbeiter, Buchhalter, Bademeister, Bildhauer, Bürgermeister
C: Chemiker, Chirurg, Chefkoch, Clown, Chauffeur, Choreograf
D: Dachdecker, Dolmetscher, Detektiv, Dirigent, Designer, Dozent, Drogist, Dichter, Diplomat
E: Elektriker, Erzieher, Ernährungsberater, Ergotherapeut, Einzelhandelskaufmann, Entwickler, Elektroniker, Eisenbahner
F: Friseur, Feuerwehrmann, Fotograf, Florist, Fleischer, Fliesenleger, Fahrlehrer, Förster, Fischer, Flugbegleiter
G: Gärtner, Geologe, Gastwirt, Glaser, Goldschmied, Grafiker, Gerichtsvollzieher, Gebäudereiniger, Gutachter
H: Hausmeister, Hebamme, Heilpraktiker, Hotelkaufmann, Handwerker, Hundetrainer, Historiker, Hufschmied, Hörgeräteakustiker
I: Ingenieur, Informatiker, Installateur, Imker, Immobilienmakler, Intendant, Illustrator, Industriemechaniker, Innenarchitekt
J: Journalist, Jurist, Jäger, Juwelier, Jockey, Jugendleiter
K: Koch, Kellner, Krankenpfleger, Kaufmann, Klempner, Kfz-Mechaniker, Kosmetiker, Kapitän, Kameramann, Konditor, Kassierer, Künstler, Kranführer, Kurier
L: Lehrer, Lokführer, Landwirt, Lagerist, Lektor, Logopäde, Lkw-Fahrer, Lotse
M: Maurer, Metzger, Mechaniker, Maler, Musiker, Mathematiker, Masseur, Müllmann, Modedesigner, Moderator, Matrose, Metallbauer, Mediziner
N: Notar, Notarzt, Nachrichtensprecher, Näher, Nachhilfelehrer, Netzwerktechniker
O: Optiker, Orthopäde, Organist, Oberarzt, Ornithologe, Ofenbauer, Obstbauer, Opernsänger
P: Polizist, Pilot, Pfarrer, Programmierer, Psychologe, Postbote, Pfleger, Physiker, Pädagoge, Physiotherapeut, Politiker, Pförtner, Pianist
Q: Qualitätsprüfer, Qualitätsmanager, Quizmaster
R: Richter, Reporter, Rechtsanwalt, Redakteur, Restaurator, Rettungssanitäter, Reiseleiter, Raumausstatter, Rennfahrer, Radiomoderator
S: Schreiner, Schneider, Sänger, Schauspieler, Schlosser, Soldat, Sekretär, Sozialarbeiter, Steuerberater, Schuster, Schornsteinfeger, Schiedsrichter, Sportler, Sanitäter
T: Tischler, Taxifahrer, Tierarzt, Tänzer, Trainer, Techniker, Tierpfleger, Tätowierer, Tontechniker, Therapeut
U: Uhrmacher, Unternehmer, Übersetzer, Urologe, Unternehmensberater, Unfallchirurg, Umweltingenieur
V: Verkäufer, Versicherungskaufmann, Veterinär, Verleger, Vertreter, Verwaltungsangestellter, Verfahrenstechniker
W: Winzer, Webdesigner, Wissenschaftler, Wirt, Wachmann, Weber, Wirtschaftsprüfer, Werkzeugmacher
X: Xylograf
Y: Yogalehrer, Yachtbauer
Z: Zahnarzt, Zimmermann, Zugführer, Zoowärter, Zauberer, Zahntechniker, Zollbeamter, Zeitungsausträger, Zirkusartist, Zeichner
`,
  Pflanze: `
A: Apfelbaum, Ahorn, Akazie, Aloe, Azalee, Aster, Alpenveilchen, Akelei, Ampfer, Aprikosenbaum, Amaryllis, Anemone
B: Buche, Birke, Bärlauch, Brennnessel, Basilikum, Bambus, Buchsbaum, Butterblume, Begonie, Brombeere
C: Chrysantheme, Clematis, Christrose, Chili, Calla, Chicorée
D: Distel, Dahlie, Douglasie, Dill, Dattelpalme, Drachenbaum
E: Eiche, Efeu, Erle, Esche, Enzian, Edelweiß, Eibe, Erdbeere, Eukalyptus, Erika, Engelwurz
F: Fichte, Farn, Flieder, Fingerhut, Forsythie, Feige, Fenchel, Frauenmantel, Fuchsie, Flachs
G: Gänseblümchen, Gras, Gladiole, Geranie, Ginster, Gurke, Ginkgo, Glockenblume, Goldregen, Gundermann, Gerste
H: Hasel, Holunder, Heidekraut, Hortensie, Hyazinthe, Hafer, Hanf, Hagebutte, Hibiskus, Hahnenfuß, Huflattich, Hainbuche
I: Iris, Immergrün, Ilex, Ingwer, Islandmoos
J: Jasmin, Johannisbeere, Johanniskraut, Judasbaum, Jute
K: Kiefer, Kaktus, Kirschbaum, Klee, Kamille, Kastanie, Krokus, Kürbis, Kornblume, Kartoffel, Knoblauch, Klatschmohn, Kresse
L: Linde, Lavendel, Löwenzahn, Lilie, Lärche, Lorbeer, Lupine, Levkoje, Lotus, Liguster, Lein
M: Mohn, Margerite, Moos, Maiglöckchen, Mais, Minze, Mammutbaum, Mistel, Magnolie, Mandelbaum, Majoran
N: Narzisse, Nelke, Nussbaum, Nachtkerze, Nieswurz, Nachtschatten, Nadelbaum
O: Olive, Orchidee, Oleander, Orangenbaum, Osterglocke, Oregano
P: Pappel, Petersilie, Pfingstrose, Primel, Palme, Pfirsichbaum, Pfefferminze, Platane, Pampasgras
Q: Quitte, Quendel, Quecke, Quinoa
R: Rose, Rhododendron, Raps, Roggen, Rotbuche, Rosmarin, Rettich, Rittersporn, Rübe, Ringelblume, Robinie
S: Sonnenblume, Salbei, Schilf, Seerose, Schneeglöckchen, Stiefmütterchen, Schnittlauch, Sauerklee, Spitzwegerich, Stechpalme, Strohblume, Sanddorn
T: Tanne, Tulpe, Thymian, Tomate, Trauerweide, Tabak, Taubnessel
U: Ulme, Usambaraveilchen
V: Veilchen, Vergissmeinnicht, Venusfliegenfalle, Vogelbeere, Vanille, Verbene
W: Weide, Weizen, Weißdorn, Wacholder, Walnuss, Wermut, Weinrebe, Wiesenklee, Wegerich, Wicke, Wasserlilie
Y: Yucca, Ysop, Yams
Z: Zypresse, Zwiebel, Zitronenbaum, Zinnie, Zuckerrübe, Zucchini, Zeder, Zaubernuss, Zistrose
`,
  'Essen und Trinken': `
A: Apfel, Apfelsaft, Apfelkuchen, Ananas, Aprikose, Avocado, Auflauf, Aperol, Artischocke, Austern, Aal
B: Brot, Banane, Butter, Bratwurst, Brötchen, Bier, Birne, Blumenkohl, Bohnen, Brezel, Bratkartoffeln, Buletten, Burger, Bonbon
C: Cola, Currywurst, Cornflakes, Cappuccino, Chips, Croissant, Cheeseburger, Camembert, Couscous, Cocktail
D: Döner, Dattel, Donut, Dorade, Dinkelbrot, Dessert, Dickmilch
E: Eis, Ei, Erdbeere, Erbsensuppe, Eierkuchen, Eistee, Eintopf, Espresso, Erdnuss, Eiersalat, Essig
F: Fisch, Fleisch, Frikadelle, Fanta, Fischstäbchen, Flammkuchen, Feige, Frühlingsrolle, Fruchtsaft, Falafel, Fondue, Frischkäse
G: Gurke, Gulasch, Gemüse, Gummibärchen, Grießbrei, Gnocchi, Grünkohl, Gänsebraten, Granatapfel, Glühwein, Gyros, Gemüsesuppe
H: Hamburger, Honig, Hähnchen, Himbeere, Hotdog, Haferflocken, Hummus, Hackbraten, Haselnuss, Heidelbeere, Hirse, Hering, Holundersaft
I: Ingwer, Ingwertee, Irish Coffee, Instantkaffee
J: Joghurt, Johannisbeere, Jägerschnitzel, Jackfrucht, Jasmintee
K: Kuchen, Kartoffel, Käse, Kaffee, Keks, Knödel, Kirsche, Kakao, Kohlrabi, Kürbissuppe, Kiwi, Kartoffelsalat, Kassler, Karotte, Kefir, Krapfen
L: Lasagne, Linsensuppe, Limonade, Lachs, Leberwurst, Lebkuchen, Lakritz, Leberkäse, Lauch, Litschi, Limette, Latte macchiato
M: Milch, Müsli, Marmelade, Mandel, Mango, Maultasche, Möhre, Mineralwasser, Mozzarella, Milchreis, Mettbrötchen, Melone, Muffin, Marzipan
N: Nudeln, Nutella, Nussecke, Nuss, Nougat, Nektarine, Naturjoghurt, Nasi Goreng, Nusskuchen, Nachtisch
O: Orange, Orangensaft, Oliven, Omelett, Obstsalat, Ofenkartoffel, Ouzo, Obstkuchen
P: Pizza, Pommes, Pfannkuchen, Pasta, Pudding, Pflaume, Paprika, Pilze, Popcorn, Pfirsich, Pute, Pesto, Pralinen, Pfefferminztee
Q: Quark, Quiche, Quarkkeulchen, Quesadilla, Quarktasche
R: Reis, Rührei, Rotkohl, Rosinen, Rindersteak, Rinderroulade, Rosenkohl, Radieschen, Rotwein, Rhabarberkuchen, Räucherlachs, Rote Grütze, Ravioli
S: Spaghetti, Schnitzel, Salat, Suppe, Schokolade, Sahne, Salami, Saft, Spinat, Spätzle, Sushi, Sekt, Schinken, Sauerkraut, Semmel
T: Tomate, Tee, Torte, Tortilla, Tiramisu, Toast, Thunfisch, Traube, Tofu, Tomatensuppe, Tacos, Tzatziki
U: Udon, Uhudler, Ungarisches Gulasch
V: Vanilleeis, Vanillepudding, Vollkornbrot, Vanillesoße, Vollmilchschokolade
W: Wurst, Wasser, Waffel, Wein, Weintrauben, Wassermelone, Weißbrot, Würstchen, Walnuss, Wiener Schnitzel, Whisky, Weißwurst, Wirsing, Windbeutel
X: Xylit
Y: Yoghurt, Yakitori, Yorkshire Pudding, Yuzu
Z: Zwiebel, Zucker, Zitrone, Zimtschnecke, Zwetschgenkuchen, Zucchini, Zwieback, Zitronensaft, Zimtsterne, Zuckerwatte, Zwiebelkuchen, Zartbitterschokolade
`,
  Gegenstand: `
A: Auto, Armbanduhr, Anspitzer, Aktentasche, Ampel, Akku, Aschenbecher, Abfalleimer, Angel, Amboss, Armband, Axt
B: Buch, Bett, Brille, Besen, Ball, Bleistift, Bürste, Bügeleisen, Badewanne, Bohrmaschine, Brieftasche, Becher, Blumentopf, Bank, Bildschirm
C: Computer, Couch, Cello, Controller, Container, Campingkocher, Champagnerglas
D: Dose, Decke, Dusche, Drucker, Dosenöffner, Drehstuhl, Duschvorhang, Dübel, Dachziegel
E: Eimer, Einkaufswagen, Eierbecher, Esstisch, Etui, Eieruhr, Edding, Eispickel, Einkaufstasche, Einmachglas
F: Fahrrad, Fernseher, Flasche, Fenster, Federmäppchen, Füller, Föhn, Fernbedienung, Feuerzeug, Fotoapparat, Flöte, Fußball, Fahne
G: Gabel, Glas, Gitarre, Gießkanne, Geldbeutel, Geschirrtuch, Gummiband, Gardine, Globus, Gürtel, Grill
H: Hammer, Handy, Handtuch, Herd, Haarbürste, Hocker, Heft, Heizung, Helm, Handschuh, Hängematte, Haken, Hose
I: Isomatte, Inliner, Imbusschlüssel, Instrument, Insektenspray
J: Jacke, Jeans, Joystick, Jalousie, Jutebeutel, Jo-Jo
K: Kissen, Kamm, Kugelschreiber, Koffer, Kerze, Kühlschrank, Kaffeemaschine, Kamera, Kleiderschrank, Kochtopf, Klingel, Kette, Kopfhörer
L: Lampe, Lineal, Löffel, Laptop, Leiter, Lautsprecher, Lupe, Luftballon, Locher, Lenkrad, Laterne, Lesezeichen, Liegestuhl
M: Messer, Mikrowelle, Maus, Mülleimer, Matratze, Mütze, Mikrofon, Magnet, Mixer, Münze, Mantel, Mörser
N: Nadel, Notizbuch, Nagel, Nagelschere, Nähmaschine, Nachttisch, Nussknacker, Nudelholz, Notenständer, Nachtlicht, Netz
O: Ofen, Ohrring, Ordner, Orgel, Ohrstöpsel, Opernglas, Ölkanne, Oberhemd
P: Papier, Pinsel, Pfanne, Puppe, Pinzette, Plakat, Pult, Portemonnaie, Puzzle, Pumpe, Pfeife, Poster, Plüschtier
Q: Quirl, Quaste, Quietscheente, Quarzuhr
R: Regenschirm, Radiergummi, Rucksack, Radio, Rasierer, Regal, Roller, Rechner, Rührlöffel, Rolltreppe, Reißverschluss, Rettungsring, Rad
S: Stuhl, Schere, Schrank, Sofa, Stift, Schlüssel, Spiegel, Staubsauger, Schuh, Sessel, Schreibtisch, Seil, Spielzeug, Schaufel, Schaukel, Spülmaschine
T: Tisch, Tasche, Telefon, Tasse, Tür, Teller, Topf, Taschenlampe, Tafel, Teppich, Tischlampe, Toaster, Trommel, Thermometer, Tonne, Teekanne
U: Uhr, Ukulele, Umzugskarton, Untersetzer, Unterlegscheibe, USB-Stick, Umhängetasche, Unterhose
V: Vase, Ventilator, Vorhang, Violine, Vogelkäfig, Vorhängeschloss, Verlängerungskabel, Vitrine, Visitenkarte
W: Wecker, Waschmaschine, Wasserhahn, Waage, Wanduhr, Werkzeugkasten, Wäscheklammer, Wasserkocher, Wagen, Wäscheständer, Wärmflasche, Wolldecke
X: Xylophon
Y: Yogamatte, Yoyo, Yacht
Z: Zahnbürste, Zange, Zirkel, Zelt, Zeitung, Zollstock, Zeichenblock, Zahnpasta, Zuckerdose, Zaun, Zündkerze, Zettel, Zahnrad
`,
  Körperteil: `
A: Arm, Auge, Achsel, Augenbraue, Augenlid, Achillessehne, Ader, Arterie, Aorta
B: Bein, Bauch, Brust, Backe, Bizeps, Bauchnabel, Blinddarm, Brustkorb, Becken, Bandscheibe, Blase
C: Cornea, Cerebellum
D: Daumen, Darm, Dickdarm, Dünndarm, Drüse, Daumenballen, Dermis
E: Ellbogen, Eckzahn, Eierstock, Eileiter, Enddarm, Epidermis, Ellenbeuge, Elle
F: Finger, Fuß, Fingernagel, Ferse, Fußsohle, Fußgelenk, Fingerkuppe, Fersenbein, Fußknöchel, Fußballen
G: Gesicht, Gehirn, Gaumen, Gelenk, Gesäß, Gebiss, Gaumenzäpfchen, Galle, Gebärmutter, Genick, Gehörgang, Gaumensegel
H: Hand, Hals, Herz, Haut, Haare, Hüfte, Handgelenk, Hinterkopf, Hornhaut, Handfläche, Hoden, Harnblase, Halswirbel, Hirnhaut
I: Iris, Innenohr, Ischiasnerv
J: Jochbein, Jochbogen, Jejunum
K: Kopf, Knie, Kinn, Knöchel, Kehle, Kiefer, Knochen, Kniescheibe, Kehlkopf, Knorpel, Kreuzbein, Kniekehle, Kopfhaut, Kleinhirn
L: Lippe, Lunge, Leber, Leiste, Lende, Lendenwirbel, Lymphknoten, Luftröhre
M: Mund, Magen, Muskel, Milz, Mandeln, Mittelfinger, Mundhöhle, Mittelohr, Mittelfuß, Mundwinkel
N: Nase, Nacken, Nagel, Niere, Nasenflügel, Nasenbein, Nasenloch, Nerven, Nasenscheidewand, Nasenspitze, Nabel, Nebenniere
O: Ohr, Oberarm, Oberschenkel, Ohrläppchen, Ohrmuschel, Oberlippe, Oberkiefer, Oberbauch
P: Po, Pupille, Pulsader, Pankreas, Pfortader
Q: Quadrizeps, Querfortsatz
R: Rücken, Rippe, Rachen, Rumpf, Rückgrat, Rückenmark, Rippenfell, Rippenbogen, Regenbogenhaut
S: Schulter, Schädel, Schienbein, Schenkel, Stirn, Speiseröhre, Sehne, Schläfe, Schultergelenk, Sprunggelenk, Schilddrüse, Speicheldrüse, Schambein, Steißbein, Schweißdrüse
T: Taille, Trommelfell, Tränendrüse, Trizeps, Trachea, Tränenkanal
U: Unterarm, Unterschenkel, Unterkiefer, Unterlippe, Unterleib, Ulna, Unterhaut
V: Vene, Vorhof, Vorderarm, Vagusnerv
W: Wade, Wange, Wirbelsäule, Wimper, Wirbel, Wadenbein, Wangenknochen, Weisheitszahn, Wurmfortsatz
Z: Zunge, Zahn, Zeh, Zehennagel, Zahnfleisch, Zwerchfell, Zungenbein, Zeigefinger, Zwölffingerdarm, Zehenspitze, Zahnschmelz, Zehengelenk
`,
};

/** Kategorie → Buchstabe → Liste (häufig → selten). */
export const DICT = {};
const KNOWN = {};
for (const [cat, text] of Object.entries(RAW)) {
  DICT[cat] = {};
  KNOWN[cat] = new Set();
  for (const line of text.split('\n')) {
    const m = /^([A-Z]):\s*(.+)$/.exec(line.trim());
    if (!m) continue;
    const words = m[2].split(',').map((w) => w.trim()).filter(Boolean);
    DICT[cat][m[1]] = words;
    for (const w of words) KNOWN[cat].add(normalize(w));
  }
}

/** Die eingebauten Kategorien in fester Reihenfolge. */
export const DICT_CATEGORIES = Object.keys(RAW);

// Zusätzliche Schreibweisen, die ebenfalls das Wörterbuch einer eingebauten Kategorie bekommen.
const BY_NAME = new Map(DICT_CATEGORIES.map((c) => [normalize(c), c]));
BY_NAME.set(normalize('Vorname'), 'Name');
BY_NAME.set(normalize('Koerperteil'), 'Körperteil');

/** Welches Wörterbuch gehört zu einem Kategorienamen (z. B. „tier“ → „Tier“)? null, wenn es keins gibt. */
export function dictKeyOf(categoryName) {
  return BY_NAME.get(normalize(categoryName)) ?? null;
}

/** Wörter einer Kategorie zu einem Buchstaben (häufig → selten), leer wenn es keine gibt. */
export function wordsFor(key, letter) {
  return DICT[key]?.[String(letter).toUpperCase()] ?? [];
}

/** Steht das Wort (normalisiert verglichen) im Wörterbuch der Kategorie? */
export function isKnown(key, text) {
  return !!KNOWN[key] && KNOWN[key].has(normalize(text));
}

/** Anzahl aller Einträge (für Tests und Bericht). */
export function dictSize() {
  let n = 0;
  for (const cat of DICT_CATEGORIES) for (const l of Object.values(DICT[cat])) n += l.length;
  return n;
}
