const ImaraLogo = ({ size = 40, className = '', variant = 'default' }) => {
  if (variant === 'editorial') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        {/* Minimal Architectural Shield */}
        <path
          d="M60 16 L90 28 L90 58 Q90 82 60 100 Q30 82 30 58 L30 28 Z"
          fill="#FAF7F1"
          stroke="#D7BE9D"
          strokeWidth="2.5"
        />
        {/* Twin Pillars Forming Architectural 'A' */}
        <path
          d="M42 88 L42 48 L55 30 L59 38 L59 88 Z"
          fill="#493326"
        />
        <path
          d="M61 88 L61 38 L65 30 L78 48 L78 88 Z"
          fill="#493326"
        />
        {/* Bronze Crossbar */}
        <rect x="45" y="60" width="30" height="7" rx="1.5" fill="#79563F" />
        {/* Peak Keystone */}
        <path d="M55 30 L60 19 L65 30 L60 34 Z" fill="#D7BE9D" />
        {/* Foundation Line */}
        <rect x="38" y="90" width="44" height="5" rx="2" fill="#493326" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        <linearGradient id="primaryGradient" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#493326" />
          <stop offset="55%" stopColor="#79563F" />
          <stop offset="100%" stopColor="#D7BE9D" />
        </linearGradient>

        <linearGradient id="accentGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#79563F" />
          <stop offset="100%" stopColor="#D7BE9D" />
        </linearGradient>
      </defs>

      {/* Background Shield */}
      <path
        d="M60 15 L90 27 L90 58 Q90 82 60 100 Q30 82 30 58 L30 27 Z"
        fill="#FAF7F1"
        stroke="#D7BE9D"
        strokeWidth="2.5"
      />

      {/* Left Pillar of 'A' */}
      <path
        d="M42 90 L42 48 L46 42 L54 30 L58 38 L60 48 L60 90 Z"
        fill="url(#primaryGradient)"
        stroke="#493326"
        strokeWidth="1.2"
        strokeLinejoin="miter"
      />

      {/* Right Pillar of 'A' */}
      <path
        d="M60 90 L60 48 L62 38 L66 30 L74 42 L78 48 L78 90 Z"
        fill="url(#primaryGradient)"
        stroke="#493326"
        strokeWidth="1.2"
        strokeLinejoin="miter"
      />

      {/* Crossbar */}
      <rect
        x="45"
        y="60"
        width="30"
        height="8"
        fill="#79563F"
        rx="2"
      />

      {/* Top Crown */}
      <path
        d="M54 30 L60 18 L66 30 L64 34 L60 31 L56 34 Z"
        fill="#D7BE9D"
        stroke="#79563F"
        strokeWidth="1"
      />
      <circle cx="60" cy="24" r="2.5" fill="#493326" />

      {/* Interlocking Joints */}
      <circle cx="54" cy="53" r="4" fill="#493326" />
      <circle cx="54" cy="53" r="2" fill="#FAF7F1" />
      <circle cx="66" cy="53" r="4" fill="#79563F" />
      <circle cx="66" cy="53" r="2" fill="#FAF7F1" />

      {/* Foundation Base */}
      <rect
        x="38"
        y="90"
        width="44"
        height="6"
        fill="#493326"
        rx="3"
      />
    </svg>
  );
};

export default ImaraLogo;
