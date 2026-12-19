export function StudioCover() {
  return (
    <svg
      viewBox="0 0 640 280"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="fv-cover"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#f5cf9d" />
          <stop offset="1" stopColor="#fa8d56" />
        </linearGradient>
        <filter id="paper">
          <feTurbulence
            baseFrequency=".67"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <rect width="640" height="280" fill="url(#sky)" />
      <circle cx="395" cy="115" r="77" fill="#fff0bf" />
      {["#eb7040", "#cb482f", "#8e3431", "#452933", "#20212a"].map(
        (color, i) => {
          const points = Array.from({ length: 129 }, (_, j) => {
            const x = j * 5;
            const y =
              143 +
              i * 29 +
              32 * Math.sin(x / 106 - i * 0.83) +
              21 * Math.cos(x / 51 + i * 1.7) +
              5 * Math.sin(x / 12 + i) * Math.cos(x / 25) +
              2 * Math.sin(j * 9);
            return x + "," + y.toFixed(1);
          }).join(" ");
          return (
            <g key={color}>
              <polygon points={points + " 640,320 0,320"} fill={color} />
              {Array.from({ length: 16 }, (_, k) => (
                <polyline
                  key={k}
                  points={points}
                  transform={`translate(0 ${k * 4})`}
                  stroke="#ffefd3"
                  strokeOpacity=".19"
                  strokeWidth=".7"
                  fill="none"
                />
              ))}
            </g>
          );
        },
      )}
      <rect
        width="640"
        height="280"
        filter="url(#paper)"
        opacity=".24"
        style={{ mixBlendMode: "multiply" }}
      />
    </svg>
  );
}
