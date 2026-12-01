import type { Metadata } from "next";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Question sources and credits | Rusty Trivia",
  alternates: { canonical: "https://rustytrivia.vercel.app/question-credits" },
};

export default function QuestionCredits() {
  return (
    <main className={styles.page}>
      <article className={styles.article}>
        <a href="/">← Play Rusty Trivia</a>
        <h1>Question sources and credits</h1>
        <p>Rusty’s questions draw on museum collections, scientific records, rulebooks and the people who document their crafts.</p>

        <h2>Television, movies and art</h2>
        <p>
          Television cast, character and premiere data adapted from TVmaze appear in the TV Shows bank. Those adaptations are available under the same Creative Commons Attribution-ShareAlike 4.0 license.{" "}
          <a href="https://www.tvmaze.com/api">TVmaze API</a>{" · "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
        </p>
        <p>
          Wikidata contributors supplied factual records on films, artworks, cars, athletes and video games.{" "}
          <a href="https://www.wikidata.org/wiki/Wikidata:Licensing">Wikidata and CC0</a>
        </p>
        <p>
          Explore the museum records behind Andrew Wyeth’s Christina’s World and Titian’s Bacchus and Ariadne.{" "}
          <a href="https://www.moma.org/collection/works/78455">Museum of Modern Art</a>{" · "}
          <a href="https://www.nationalgallery.org.uk/paintings/titian-bacchus-and-ariadne">National Gallery</a>
        </p>

        <h2>Animals</h2>
        <p>
          Mammal names, classifications and ranges were selected and adapted from version 2.4 of the Mammal Diversity Database.{" "}
          <a href="https://doi.org/10.5281/zenodo.18135819">Mammal Diversity Database</a>{" · "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
        </p>
        <p>
          Bird and mammal trait references include EltonTraits by Hamish Wilman, Jonathan Belmaker, Jennifer Simpson, Carolina de la Rosa, Marcelo M. Rivadeneira and Walter Jetz.{" "}
          <a href="https://wiley.figshare.com/articles/dataset/Data_Paper_Data_Paper/3559887">EltonTraits data</a>{" · "}
          <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>
        </p>

        <h2>Geography, science and technology</h2>
        <p>
          Country names, capitals and geographic metadata include a selection from Countries by mledoze and contributors. The selection is available under the Open Database License 1.0.{" "}
          <a href="https://github.com/mledoze/countries/tree/5d15c0ff8c87ef2f1f8e944093522d4b2de2dd5b">Countries dataset</a>{" · "}
          <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>{" · "}
          <a href="/country-reference.json" download>Download Rusty’s selection (JSON)</a>
        </p>
        <p>
          Flag details were checked against the CIA World Factbook archive. Park, water and weather facts draw on the National Park Service, U.S. Geological Survey and National Weather Service.{" "}
          <a href="https://github.com/factbook/factbook.json">World Factbook archive</a>{" · "}
          <a href="https://www.nps.gov/subjects/developer/api-documentation.htm">National Park Service</a>{" · "}
          <a href="https://www.usgs.gov/special-topics/water-science-school">Water Science School</a>{" · "}
          <a href="https://forecast.weather.gov/glossary.php">Weather glossary</a>
        </p>
        <p>
          Chemistry, scientific discoveries, spacecraft and the night sky draw on reference tables, award records and mission archives.{" "}
          <a href="https://pubchem.ncbi.nlm.nih.gov/periodic-table/">PubChem</a>{" · "}
          <a href="https://periodic-table.rsc.org/">Royal Society of Chemistry</a>{" · "}
          <a href="https://www.nobelprize.org/about/developer-zone-2/">Nobel Prize data</a>{" · "}
          <a href="https://science.nasa.gov/science-missions/">NASA missions</a>{" · "}
          <a href="https://www.iau.org/IAU/Astronomy-FAQs/Constellations.aspx">International Astronomical Union</a>
        </p>
        <p>
          Technical references include the U.S. Department of Energy’s heating guides and Mozilla’s web technology documentation.{" "}
          <a href="https://www.energy.gov/energysaver/heat-pump-systems">Energy Saver</a>{" · "}
          <a href="https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Containers">MDN Web Docs</a>
        </p>

        <h2>Cars, sports, games and food</h2>
        <p>
          Courtesy of FuelEconomy.gov, U.S. Dept. of Energy. The U.S. vehicle records supply specifications for questions in the Cars topic.{" "}
          <a href="https://www.fueleconomy.gov/feg/download.shtml">Vehicle records</a>
        </p>
        <p>
          Historical Olympic results were checked against Olympedia records compiled in Keith Galli’s Olympics Dataset.{" "}
          <a href="https://www.olympedia.org/">Olympedia</a>{" · "}
          <a href="https://github.com/KeithGalli/Olympics-Dataset">Olympics Dataset and license</a>
        </p>
        <p>
          Pokémon game traits were checked against PokéAPI. Pokémon names are trademarks of Nintendo.{" "}
          <a href="https://pokeapi.co/">PokéAPI</a>{" · "}
          <a href="https://github.com/PokeAPI/pokeapi/blob/master/LICENSE.md">PokéAPI credits and license</a>
        </p>
        <p>
          Classic cocktail ingredient references include recipes published by the International Bartenders Association.{" "}
          <a href="https://iba-world.com/cocktails/">IBA cocktails</a>
        </p>
        <p>
          Tabletop rules and puzzle conventions were checked against game publishers and governing bodies.{" "}
          <a href="https://handbook.fide.com/">FIDE Handbook</a>{" · "}
          <a href="https://www.catan.com/understand-catan/game-rules">CATAN rules</a>{" · "}
          <a href="https://www.nikoli.co.jp/en/puzzles/">Nikoli puzzles</a>{" · "}
          <a href="https://www.acbl.org/learn/">American Contract Bridge League</a>
        </p>

        <h2>Crafts and hobbies</h2>
        <p>
          Craft references include yarn standards, loom makers’ explanations, modelmaking guides and leatherwork terminology.{" "}
          <a href="https://www.craftyarncouncil.com/standards/crochet-abbreviations">Craft Yarn Council</a>{" · "}
          <a href="https://schachtspindle.com/blogs/faqs/weaving-terms">Schacht Spindle Company</a>{" · "}
          <a href="https://www.tamiya.com/english/modeling_guide_en.html">Tamiya</a>{" · "}
          <a href="https://tandyleather.com/blogs/tandy-blog/leathercrafting-glossary-and-terms">Tandy Leather</a>
        </p>

        <h2>History and performance</h2>
        <p>
          References include UNESCO’s records of cultural sites and traditions, the Nobel Prize archives, the U.S. National Archives, the Royal Shakespeare Company and the Broadway League.{" "}
          <a href="https://whc.unesco.org/en/list/">World Heritage List</a>{" · "}
          <a href="https://ich.unesco.org/en/lists">Living Heritage lists</a>{" · "}
          <a href="https://www.nobelprize.org/prizes/lists/all-nobel-peace-prizes/">Nobel Peace Prizes</a>{" · "}
          <a href="https://www.archives.gov/milestone-documents/list">Milestone Documents</a>{" · "}
          <a href="https://www.rsc.org.uk/shakespeares-plays">Shakespeare’s plays</a>{" · "}
          <a href="https://www.ibdb.com/">Internet Broadway Database</a>
        </p>
      </article>
    </main>
  );
}
