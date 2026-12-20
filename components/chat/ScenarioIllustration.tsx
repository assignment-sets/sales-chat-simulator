const ink = "#231f1b";
const paper = "#fff9ed";
const ember = "#f46a25";

function SecurityReview() {
  return (
    <>
      <g transform="rotate(-11 74 59)">
        <path fill={ink} d="M45 20H94L110 36V99H45Z" />
        <path d="M42 16H91L107 32V95H42Z" />
        <path fill="#f1dbba" d="M91 16V32H107Z" />
        <path strokeWidth="5" d="M54 32H72" />
        <path strokeWidth="2" d="M54 44H94M54 51H84M54 58H93M54 65H73" />
        <path fill="none" strokeWidth="1.8" d="M52 83Q68 63 61 79T70 79L72 82L78 80" />
      </g>
      <g transform="rotate(10 109 72)">
        <path fill={ink} d="M79 55Q96 52 109 43Q122 52 139 55V67Q139 94 109 108Q79 94 79 67Z" />
        <path fill={ember} d="M79 51Q96 48 109 39Q122 48 139 51V63Q139 90 109 104Q79 90 79 63Z" />
        <path fill="none" stroke={paper} strokeWidth="1.6" d="M85 56Q98 53 109 46Q120 53 133 56V63Q133 86 109 97Q85 86 85 63Z" />
        <path d="M93 70L99 64L106 71L120 56L126 62L106 83Z" />
      </g>
      <path d="M118 29L122 17M128 34L140 24M136 41L146 39M23 71L32 73M24 85L34 81" />
    </>
  );
}

function ProvingROI() {
  return (
    <>
      <g transform="rotate(-6 96 55)">
        <rect x="55" y="25" width="86" height="62" rx="6" fill={ink} />
        <rect x="52" y="21" width="86" height="62" rx="6" />
        <path fill="#f1dbba" stroke="none" d="M72 72V60H80V72ZM87 72V52H95V72ZM102 72V57H110V72ZM117 72V43H125V72Z" />
        <path d="M65 73H126" />
        <path fill="none" stroke={ember} strokeWidth="5" d="M66 54L89 36L103 45L132 15M119 15H132V28" />
      </g>
      <g transform="rotate(12 57 75)">
        <rect x="36" y="48" width="44" height="56" rx="6" fill={ink} />
        <rect x="33" y="44" width="44" height="56" rx="6" />
        <rect x="39" y="50" width="32" height="12" rx="2" fill={ink} />
        <path stroke={paper} strokeWidth="1.6" d="M62 54V58H66V54Z" />
        <path strokeWidth="5" d="M42 71H45M54 71H57M66 71H69M42 81H45M54 81H57M42 91H45M54 91H57" />
        <path stroke={ember} strokeWidth="6" d="M67 81V91" />
      </g>
      <g transform="rotate(-15 119 84)">
        <circle cx="123" cy="86" r="21" fill={ink} />
        <circle cx="119" cy="84" r="21" fill={ember} />
        <circle cx="119" cy="84" r="16.5" stroke={paper} strokeWidth="1.5" fill="none" />
        <path fill="none" d="M125 78C122 74 113 75 113 80S125 82 125 88S115 93 113 90M119 73V95" />
      </g>
      <path d="M32 39L23 35M39 33L33 23M148 52L157 48M150 61L157 63" />
    </>
  );
}

function InboundDiscovery() {
  return (
    <>
      <g transform="rotate(-9 68 55)">
        <path fill={ink} d="M29 62V50A39 39 0 0 1 107 50V62H98V50A30 30 0 0 0 38 50V62Z" />
        <path fill="none" stroke={paper} strokeWidth="1.7" d="M33 47Q36 22 60 16" />
        <rect x="24" y="51" width="17" height="25" rx="8" fill={ember} />
        <rect x="34" y="45" width="15" height="37" rx="7" fill={ink} />
        <path stroke={paper} strokeWidth="2" d="M39 52V68" />
        <path fill="none" strokeWidth="4" d="M31 76Q29 94 45 94" />
        <rect x="41" y="89" width="15" height="9" rx="4.5" fill={ember} />
      </g>
      <g transform="rotate(6 124 54)">
        <path fill={ink} d="M105 31H137A17 17 0 0 1 154 48V55Q154 65 144 70L147 81L129 72H105A17 17 0 0 1 88 55V48A17 17 0 0 1 105 31Z" />
        <path stroke={paper} d="M107 45H140M118 54H136" />
      </g>
      <g transform="rotate(-6 94 78)">
        <path fill={ink} d="M80 58H110A20 20 0 0 1 110 98H94L74 109L76 98Q60 94 60 78A20 20 0 0 1 80 58Z" />
        <path fill={ember} d="M78 54H108A20 20 0 0 1 108 94H92L72 105L74 94Q58 90 58 74A20 20 0 0 1 78 54Z" />
        <path strokeWidth="7" d="M79 74H79.1M93 74H93.1M107 74H107.1" />
      </g>
      <path d="M116 20L118 11M126 22L134 13M136 25L143 22" />
    </>
  );
}

const illustrations = [SecurityReview, ProvingROI, InboundDiscovery];

export default function ScenarioIllustration({ index }: { index: number }) {
  const Illustration = illustrations[index];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 120"
      className="w-full"
      stroke={ink}
      strokeWidth="2.8"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill={paper}
    >
      <ellipse cx="90" cy="108" rx="59" ry="5" fill={ink} opacity=".09" stroke="none" />
      <Illustration />
    </svg>
  );
}
