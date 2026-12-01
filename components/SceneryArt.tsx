import type { Biome } from "@/lib/world";

// Landmarks share a baseline at (0, 0). The landscape places them in world
// coordinates so they keep their shape and position while a biome changes.
export const landmarks: Record<Biome, string[]> = {
  meadow: ["oak", "pine", "meadow-flowers", "mill", "oak", "pine"],
  snow: ["snow-pine", "snow-pine", "cabin", "pine", "snow-pine"],
  jungle: ["palm", "fern", "palm", "fern"],
  desert: ["mesa", "cactus", "rock", "cactus", "mesa"],
  city: ["tower", "townhouse", "antenna", "townhouse"],
  ocean: ["lighthouse", "sail", "wave", "wave"],
  underwater: ["kelp", "coral", "kelp", "reef"],
  sky: ["cloud-isle", "balloon", "cloud"],
  space: ["asteroid", "moonlet", "asteroid", "satellite"],
};

function Pine({ snowy }: { snowy?: boolean }) {
  return (
    <g>
      <path fill="#73513d" d="M-4 0 -3 -48 4 -48 6 0Z" />
      <path
        fill={snowy ? "#386c78" : "#376c57"}
        d="M0 -109 -21 -71 -11 -72 -30 -43 -18 -45 -37 -17Q-14 -9 0 -14Q20 -10 35 -19L16 -46 29 -43 11 -72 20 -70Z"
      />
      <path fill={snowy ? "#a7d6d9" : "#659268"} d="M0 -105 -20 -72 -4 -78 -25 -46 -7 -52 -31 -20 -9 -25 3 -58Z" />
      {snowy && (
        <path
          fill="#f1f8ed"
          d="M0 -110 -16 -83 -7 -86 -3 -82 3 -89 12 -84ZM-18 -64 -27 -49 -15 -53 -9 -50 -1 -58 -6 -57ZM-22 -38 -34 -22 -21 -27 -14 -23 -2 -33Z"
        />
      )}
    </g>
  );
}

export default function SceneryArt() {
  return (
    <defs>
      <g id="land-pine">
        <Pine />
      </g>
      <g id="land-snow-pine">
        <Pine snowy />
      </g>
      <g id="land-verge">
        <path d="m-10 0 -7 -9 10 6 -2 -14 8 13 5 -8 -1 10 12 -5 -9 9Z" fill="#759064" />
        <path d="m-13 2 9 -2m2 2h12" stroke="#c6bc82" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g id="land-snowbank">
        <path fill="#e6eeea" d="M-21 1Q-14 -11 -6 -7Q1 -15 10 -7L21 1Z" />
        <path d="m-16 0 28 1" stroke="#b4cfd2" strokeWidth="2" />
      </g>
      <g id="land-oak">
        <path fill="#745543" d="M-5 0 -6 -43 -25 -65 -20 -67 -4 -54 0 -85 6 -84 5 -58 25 -78 28 -74 6 -48 7 0Z" />
        <path
          fill="#538469"
          d="M-40 -52Q-57 -60 -48 -76Q-58 -96 -37 -108Q-29 -130 -6 -121Q12 -139 29 -117Q56 -116 50 -96Q69 -73 48 -58Q39 -43 16 -50Q-8 -38 -23 -50Z"
        />
        <path
          fill="#86a969"
          d="M-49 -77Q-55 -99 -35 -106Q-28 -124 -8 -118Q8 -130 21 -117Q32 -105 19 -98Q6 -105 -3 -94Q-23 -101 -27 -84Q-39 -88 -49 -77Z"
        />
        <path fill="#b8bf78" d="M-32 -109q5 -8 14 -6q-1 5 -7 7Zm24 -9q8 -7 16 -3q-4 4 -9 4Z" />
      </g>
      <g id="land-mill">
        <path fill="#d8ad75" d="M-19 0 -11 -70 9 -70 21 0Z" />
        <path fill="#f6dda5" d="M-19 0 -11 -70 1 -70 -4 0Z" />
        <path fill="#a95640" d="M-17 -68 -1 -88 15 -69Z" />
        <path fill="#725847" d="M-5 0v-12q5 -7 10 0V0Z" />
        <g transform="translate(0 -65)">
          <g className="mill-sails">
            {[0, 90, 180, 270].map((a) => (
              <g key={a} transform={`rotate(${a})`}>
                <path d="M0 0V-47" stroke="#7b6044" strokeWidth="2.4" />
                <path fill="#fff0c6" stroke="#bda47f" strokeWidth="1.5" d="M1 -46 12 -44 8 -16 1 -17Z" />
                <path stroke="#d1b994" d="M2 -37h8m-9 9h8" />
              </g>
            ))}
          </g>
          <circle r="4" fill="#5a5747" />
        </g>
      </g>
      <g id="land-meadow-flowers">
        {[-23, -9, 6, 19].map((x, i) => (
          <g key={x} transform={`translate(${x} ${(i % 2) * -3})`}>
            <path d="M0 1Q3 -8 0 -17M1 -5 -6 -11" fill="none" stroke="#4c8162" strokeWidth="2" />
            <circle cy="-17" r="4" fill={i % 2 ? "#ffe89c" : "#fff5d3"} />
            <circle cy="-17" r="1.7" fill="#d69a46" />
          </g>
        ))}
      </g>
      <g id="land-cabin">
        <path fill="#915a41" d="M-29 0v-34l25 -19 31 20V0Z" />
        <path fill="#654c41" d="M4 -32 26 -39 30 0 3 0Z" />
        <path fill="#a66351" d="M13 -45v-17h7v22Z" />
        <path fill="#e9f6eb" d="M-39 -31 -7 -60 32 -38 26 -31 -6 -50 -30 -26Z" />
        <path fill="#ffdb89" d="M-20 -24h11v13h-11Zm27 0h9v10H7Z" />
        <path d="M-28 -4h50m-46 -4h20" stroke="#ab7655" strokeWidth="2" />
      </g>
      <g id="land-palm">
        <path fill="#926e48" d="M-7 0Q8 -59 -2 -101L5 -102Q22 -54 4 0Z" />
        <path
          fill="#2f7159"
          d="M1 -99Q-33 -134 -62 -106Q-33 -115 -8 -93Q-47 -105 -50 -65Q-35 -88 -4 -89Q-22 -65 -14 -48Q-7 -78 4 -88Q40 -63 44 -66Q38 -91 11 -98Q44 -102 55 -81Q55 -111 24 -111Q21 -131 6 -137Q13 -118 1 -99Z"
        />
        <path
          fill="#71a663"
          d="M-59 -106Q-30 -125 -1 -99Q-36 -118 -59 -106ZM6 -98Q32 -126 56 -97Q34 -109 6 -98Z"
        />
      </g>
      <g id="land-fern">
        <path
          fill="#4a9168"
          d="M0 0Q-47 -5 -48 -37Q-21 -37 -4 -9Q-31 -50 -15 -65Q0 -55 3 -13Q13 -61 34 -63Q38 -36 10 -9Q34 -39 54 -31Q48 -7 5 0Z"
        />
        <path fill="#9eaf64" d="M1 0Q-9 -20 0 -34Q13 -20 3 0Z" />
      </g>
      <g id="land-mesa">
        <path
          fill="#b77055"
          d="M-70 0 -54 -18 -42 -24 -35 -62 -22 -65 -19 -82 20 -82 25 -60 37 -57 42 -25 65 0Z"
        />
        <path fill="#de9970" d="M-71 0 -54 -18 -42 -24 -35 -62 -22 -65 -19 -82 5 -82 -2 -58 -16 -55 -25 -18Z" />
        <path fill="none" stroke="#efb184" strokeWidth="3" d="m-33 -58 29 -2m-35 27 17 -1M8 -73h12" />
      </g>
      <g id="land-cactus">
        <path
          d="M0 0v-79M0 -37h-10q-12 0 -12 -11v-16M0 -51h12q10 0 10 -11v-12"
          stroke="#427d69"
          strokeWidth="14"
          strokeLinecap="round"
          fill="none"
        />
        <path d="M-3 -3v-74m-22 17v13m44 -24v10" stroke="#84a781" strokeWidth="2.5" strokeLinecap="round" />
        <path fill="#ed9d80" d="m-3 -82 -5 -7 6 2 4 -6 1 8Z" />
      </g>
      <g id="land-rock">
        <path fill="#b67662" d="m-28 0 8 -19 19 -9 23 13 6 15Z" />
        <path fill="#dfab82" d="m-27 -2 9 -16 16 -9 3 8 -14 13Z" />
      </g>
      <g id="land-lighthouse">
        <path fill="#566c76" d="M-37 0 -12 -11 17 -10 42 0Z" />
        <path fill="#f4e9cf" d="M-12 -8 -6 -76 7 -76 14 -8Z" />
        <path fill="#cc6850" d="m-10 -31 21 -6 -2 -16 -17 5Z" />
        <path fill="#385769" d="M-10 -74v-4h2v-13h16v13h3v4Z" />
        <rect x="-5" y="-89" width="10" height="10" fill="#ffe99e" />
        <path fill="#b35d4e" d="m-13 -91 13 -11 13 11Z" />
      </g>
      <g id="land-sail">
        <path d="M0 -3v-62" stroke="#735e50" strokeWidth="2.5" />
        <path fill="#ffeaca" d="M-3 -60 -26 -12H-3Z" />
        <path fill="#e38c67" d="M3 -53 22 -14H3Z" />
        <path fill="#94634d" d="m-29 -8 56 1 -10 9h-37Z" />
        <path stroke="#e7f5df" d="M-34 4h56" />
      </g>
      <g id="land-wave" fill="none" stroke="#d0f2dd" strokeLinecap="round" strokeWidth="2.5">
        <path d="M-25 -3q13 6 25 0t23 0m-33 6h12" />
      </g>
      <g id="land-kelp" fill="#32958b">
        <path d="M-8 1Q-28 -25 -15 -55T-20 -103Q2 -88 -4 -60T1 0ZM1 0Q-7 -22 7 -44T12 -85Q29 -62 16 -40T9 0Z" />
      </g>
      <g id="land-coral" stroke="#e39281" strokeWidth="6" strokeLinecap="round" fill="none">
        <path d="M0 0q7 -33 -1 -63M2 -22q-22 -2 -24 -31m24 17q17 -3 21 -23m-38 19 -12 -6m46 -3 10 -4M0 -52l-9 -14" />
        <path d="M-8 -3 0 -12 9 -2" stroke="#bf746f" />
      </g>
      <g id="land-reef">
        <path fill="#367d85" d="M-44 0q5 -26 19 -25q-5 -32 15 -34q16 -1 17 22q24 -16 27 10L42 0Z" />
        <g fill="#73aba4">
          <circle cx="-12" cy="-42" r="4" />
          <circle cx="-19" cy="-31" r="2" />
          <circle cx="15" cy="-22" r="3" />
        </g>
      </g>
      <g id="land-cloud">
        <path
          fill="#fff5de"
          d="M-64 -4q-9 -18 15 -22q3 -30 29 -23q16 -32 43 -14q13 7 14 22q25 -7 29 13q26 -2 26 13q-12 11 -41 13h-94Z"
        />
        <path fill="#d9e7dc" d="M-61 -5q24 5 55 -3q18 9 36 2q21 1 56 -6q-10 13 -45 14h-90Z" />
      </g>
      <g id="land-cloud-isle">
        <path fill="#928a9e" d="M-54 -9 -28 11 -12 13 1 35 12 19 27 14 44 -8Z" />
        <use href="#land-cloud" transform="scale(.72)" />
      </g>
      <g id="land-balloon">
        <path fill="#e99471" d="M-7 -15C-49 -62 -28 -92 0 -92S48 -64 7 -15Z" />
        <path fill="#ffe3ab" d="M-3 -16Q-28 -74 -7 -91Q-18 -62 0 -16ZM3 -16Q23 -71 7 -91Q32 -68 7 -28Z" />
        <path d="m-8 -16 4 10h8l4 -10" fill="none" stroke="#866e5e" strokeWidth="2" />
        <rect x="-6" y="-7" width="12" height="8" rx="2" fill="#996c49" />
      </g>
      <g id="land-asteroid">
        <path fill="#9a899c" d="m-25 -7 5 -16 20 -8 21 10 8 18 -13 18 -24 2Z" />
        <path fill="#706681" d="m-25 -7 16 11 25 -1 13 -9 -5 12 -12 10 -20 1Z" />
        <g fill="#716781">
          <ellipse cx="-9" cy="-12" rx="6" ry="4" />
          <circle cx="9" cy="-7" r="3" />
        </g>
      </g>
      <g id="land-moonlet">
        <circle r="17" fill="#d9ab91" />
        <path fill="#ad8090" d="M-13 -11a17 17 0 1 0 25 0q7 19 -8 22q-12 2 -17 -8Z" />
        <circle cx="-5" cy="-6" r="4" fill="#c19084" />
      </g>
      <g id="land-satellite" transform="rotate(-18)">
        <path d="M-32 0h65" stroke="#dfc897" strokeWidth="3" />
        <path fill="#6c99c3" stroke="#b9cad8" strokeWidth="2" d="M-39 -9h26V8h-26ZM14 -9h26V8H14Z" />
        <rect x="-8" y="-9" width="17" height="19" rx="4" fill="#dfb889" />
        <path d="m0 -8 -3 -13m-9 2q7 11 17 -3" fill="none" stroke="#dce5da" strokeWidth="2" />
      </g>
      {["tower", "townhouse", "antenna"].map((id, i) => (
        <g id={`land-${id}`} key={id}>
          <path fill={["#444055", "#635268", "#384252"][i]} d={`M-21 0v-${80 + i * 22}h8v-10H9v10h14V0Z`} />
          <path d={`M2 -${87 + i * 22}v-15`} stroke="#515068" strokeWidth="2" />
          {Array.from({ length: 5 + i * 2 }, (_, j) => (
            <g key={j} fill={j % 3 ? "#e4b989" : "#8aa5bd"}>
              <rect x="-13" y={-12 - j * 11} width="6" height="4" />
              {j % 3 !== 1 && <rect x="6" y={-12 - j * 11} width="6" height="4" />}
            </g>
          ))}
        </g>
      ))}
    </defs>
  );
}
