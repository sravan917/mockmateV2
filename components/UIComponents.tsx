import React from 'react';

// Palette Reference:
// Tomato: #f06543
// Platinum: #e8e9eb
// Soft Linen: #e0dfd5
// Gunmetal: #313638
// Sandy Brown: #f09d51

// --- Skeuomorphic Button ---
export const Button: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'success' }> = ({ 
  children, 
  variant = 'primary', 
  className = '', 
  ...props 
}) => {
  const baseStyles = "relative px-6 py-3 rounded-lg font-bold uppercase tracking-wide transition-all duration-100 transform active:translate-y-1 active:shadow-[inset_0_3px_5px_rgba(0,0,0,0.5)] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#313638] disabled:opacity-60 disabled:cursor-not-allowed text-shadow-sm";
  
  // Tomato for Primary, Gunmetal/Platinum for Secondary
  const variants = {
    // Primary: Tomato
    primary: "bg-gradient-to-b from-[#f06543] to-[#c04523] text-[#e8e9eb] border-t border-[#ff8563] border-b-4 border-b-[#802513] shadow-[0_4px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.2)] hover:brightness-110",
    
    // Secondary: Soft Linen / Platinum mix
    secondary: "bg-gradient-to-b from-[#e0dfd5] to-[#c0bfb5] text-[#313638] border-t border-white border-b-4 border-b-[#8a8985] shadow-[0_4px_6px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.5)] hover:brightness-105",
    
    // Danger: Darker Red/Tomato
    danger: "bg-gradient-to-b from-[#d62828] to-[#9e1b1b] text-[#e8e9eb] border-t border-[#ff5c5c] border-b-4 border-b-[#5c0b0b] shadow-[0_4px_6px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] hover:brightness-110",
    
    // Success: Sandy Brown (as High Vis/Action) or Green
    success: "bg-gradient-to-b from-[#f09d51] to-[#d07d31] text-[#313638] border-t border-[#ffbd71] border-b-4 border-b-[#905010] shadow-[0_4px_6px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.2)] hover:brightness-110"
  };

  return (
    <button className={`${baseStyles} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
};

// --- Skeuomorphic Card ---
export const Card: React.FC<{ children: React.ReactNode; className?: string; title?: string; noPadding?: boolean }> = ({ children, className = '', title, noPadding = false }) => {
  return (
    <div className={`
      relative bg-[#313638] 
      border-t border-[#e0dfd5]/10 border-b border-black/60
      shadow-[0_15px_30px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.05)] 
      rounded-xl overflow-hidden
      ${className}
    `}>
      {/* "Screws" - Gunmetal dark */}
      <div className="absolute top-3 left-3 w-2 h-2 rounded-full bg-[#1a1c1e] shadow-[inset_0_1px_1px_rgba(255,255,255,0.1),0_1px_0_rgba(255,255,255,0.05)]"></div>
      <div className="absolute top-3 right-3 w-2 h-2 rounded-full bg-[#1a1c1e] shadow-[inset_0_1px_1px_rgba(255,255,255,0.1),0_1px_0_rgba(255,255,255,0.05)]"></div>

      {title && (
        <div className="bg-gradient-to-b from-[#3d4346] to-[#313638] px-6 py-4 border-b border-black/50 flex items-center gap-2">
          {/* LED indicator - Tomato or Sandy Brown */}
          <div className="w-2 h-2 rounded-full bg-[#f09d51] shadow-[0_0_8px_rgba(240,157,81,0.8)]"></div>
          <h3 className="text-lg font-bold text-[#e0dfd5] uppercase tracking-wider text-shadow-sm">{title}</h3>
        </div>
      )}
      <div className={noPadding ? '' : 'p-6'}>
        {children}
      </div>
    </div>
  );
};

// --- Skeuomorphic Badge ---
export const Badge: React.FC<{ children: React.ReactNode; color?: 'blue' | 'yellow' | 'green' | 'red' }> = ({ children, color = 'blue' }) => {
  // Mapping standard intent colors to our palette
  // Blue/Neutral -> Gunmetal/Platinum
  // Yellow/Warn -> Sandy Brown
  // Red/Danger -> Tomato
  // Green/Success -> Muted Green (keeping generic for semantic) or Sandy Brown
  
  const colors = {
    blue: 'bg-gradient-to-b from-[#4a5054] to-[#313638] text-[#e8e9eb] border-[#5c6368] shadow-[0_1px_2px_rgba(0,0,0,0.5)]',
    yellow: 'bg-gradient-to-b from-[#f09d51] to-[#d08031] text-[#313638] border-[#ffbd71] shadow-[0_0_10px_rgba(240,157,81,0.3)]',
    green: 'bg-gradient-to-b from-[#2a9d8f] to-[#1a6d63] text-[#e8e9eb] border-[#40bcae] shadow-[0_0_10px_rgba(42,157,143,0.3)]',
    red: 'bg-gradient-to-b from-[#f06543] to-[#c04523] text-[#313638] border-[#ff8563] shadow-[0_0_10px_rgba(240,101,67,0.3)]'
  };

  return (
    <span className={`px-3 py-1 rounded text-xs font-bold border-t border-b uppercase tracking-wide ${colors[color]} shadow-sm`}>
      {children}
    </span>
  );
};

// --- Skeuomorphic Progress Bar ---
export const ProgressBar: React.FC<{ current: number; total: number }> = ({ current, total }) => {
  const percentage = Math.min(100, (current / total) * 100);
  return (
    <div className="w-full h-4 bg-[#1a1c1e] rounded-full shadow-[inset_0_1px_3px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.05)] p-0.5 relative">
      {/* Glass reflection */}
      <div className="absolute inset-0 rounded-full bg-gradient-to-b from-white/5 to-transparent pointer-events-none"></div>
      
      <div 
        className="h-full rounded-full bg-gradient-to-b from-[#f06543] to-[#d04523] shadow-[0_0_8px_rgba(240,101,67,0.5)] transition-all duration-500 ease-out relative overflow-hidden"
        style={{ width: `${percentage}%` }}
      >
        <div className="absolute top-0 left-0 right-0 h-[50%] bg-white/20 rounded-t-full"></div>
      </div>
    </div>
  );
};

export const Spinner: React.FC = () => (
  <div className="relative w-8 h-8">
     <div className="absolute inset-0 border-4 border-[#1a1c1e] rounded-full"></div>
     <div className="absolute inset-0 border-4 border-t-[#f09d51] rounded-full animate-spin"></div>
  </div>
);