import ImaraLogo from '../components/common/ImaraLogo';
import ImaraLogoAdvanced from '../components/common/ImaraLogoAdvanced';

const LogoPreview = () => {
  const sizes = [24, 32, 48, 64, 96, 128];
  const variants = ['default', 'light', 'dark'];
  const backgrounds = [
    { name: 'White', class: 'bg-white' },
    { name: 'Light Ivory', class: 'bg-[#FAF7F1]' },
    { name: 'Deep Espresso', class: 'bg-[#292521]' },
    { name: 'Black', class: 'bg-black' },
    { name: 'Deep Bronze', class: 'bg-[#493326]' },
    { name: 'Bronze to Sand', class: 'bg-brand-gradient' },
  ];

  return (
    <div className="min-h-screen bg-[#F8F6F2] dark:bg-ink-900 p-8">
      <div className="max-w-7xl mx-auto space-y-12">
        {/* Header */}
        <div className="text-center">
          <h1 className="text-4xl font-bold text-[#292521] dark:text-white mb-4">
            Imara SACCO Logo Preview
          </h1>
          <p className="text-[#746C64] dark:text-ink-400">
            Preview all logo variations and sizes
          </p>
        </div>

        {/* Simple Logo - Different Sizes */}
        <section className="bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 rounded-2xl p-8 shadow-card">
          <h2 className="text-2xl font-bold text-[#292521] dark:text-white mb-6">
            Simple Logo (ImaraLogo) - All Sizes
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-6">
            {sizes.map(size => (
              <div key={size} className="text-center">
                <div className="bg-[#493326] rounded-xl p-6 flex items-center justify-center mb-3">
                  <ImaraLogo size={size} />
                </div>
                <p className="text-sm text-[#746C64] dark:text-ink-400">{size}px</p>
              </div>
            ))}
          </div>
        </section>

        {/* Advanced Logo - All Variants */}
        <section className="bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 rounded-2xl p-8 shadow-card">
          <h2 className="text-2xl font-bold text-[#292521] dark:text-white mb-6">
            Advanced Logo (ImaraLogoAdvanced) - All Variants
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {variants.map(variant => (
              <div key={variant}>
                <h3 className="text-lg font-semibold text-[#292521] dark:text-ink-300 mb-4 capitalize">
                  {variant} Variant
                </h3>
                <div className="space-y-4">
                  {[48, 64, 96].map(size => (
                    <div key={size} className="bg-[#493326] rounded-xl p-6 flex items-center justify-center">
                      <ImaraLogoAdvanced size={size} variant={variant} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Background Variations */}
        <section className="bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 rounded-2xl p-8 shadow-card">
          <h2 className="text-2xl font-bold text-[#292521] dark:text-white mb-6">
            Logo on Different Backgrounds
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
            {backgrounds.map(bg => (
              <div key={bg.name}>
                <h3 className="text-sm font-semibold text-[#292521] dark:text-ink-300 mb-3">
                  {bg.name}
                </h3>
                <div className={`${bg.class} rounded-xl p-8 flex items-center justify-center`}>
                  <ImaraLogoAdvanced size={64} variant="default" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Usage Examples */}
        <section className="bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 rounded-2xl p-8 shadow-card">
          <h2 className="text-2xl font-bold text-[#292521] dark:text-white mb-6">
            Usage Examples
          </h2>
          
          {/* In Header */}
          <div className="mb-8">
            <h3 className="text-lg font-semibold text-[#292521] dark:text-ink-300 mb-4">
              In Header/Navbar
            </h3>
            <div className="bg-[#493326] rounded-xl p-4">
              <div className="flex items-center gap-3">
                <ImaraLogoAdvanced size={40} variant="light" />
                <span className="text-white font-bold text-xl">Imara SACCO</span>
              </div>
            </div>
          </div>

          {/* In Card */}
          <div className="mb-8">
            <h3 className="text-lg font-semibold text-[#292521] dark:text-ink-300 mb-4">
              In Card Header
            </h3>
            <div className="bg-[#FAF7F1] dark:bg-ink-700 rounded-xl p-6">
              <div className="flex items-center gap-4 mb-4">
                <div className="w-16 h-16 bg-brand-gradient rounded-xl flex items-center justify-center">
                  <ImaraLogo size={32} />
                </div>
                <div>
                  <h4 className="text-xl font-bold text-[#292521] dark:text-white">Imara SACCO</h4>
                  <p className="text-sm text-[#746C64] dark:text-ink-400">Empowering Community Finance</p>
                </div>
              </div>
              <p className="text-[#746C64] dark:text-ink-300">
                Your trusted partner in cooperative savings and credit services.
              </p>
            </div>
          </div>

          {/* Centered Hero */}
          <div>
            <h3 className="text-lg font-semibold text-[#292521] dark:text-ink-300 mb-4">
              Hero/Landing Page
            </h3>
            <div className="bg-brand-gradient rounded-xl p-12 text-center">
              <ImaraLogoAdvanced size={160} variant="light" className="mx-auto mb-6" />
              <h2 className="text-3xl font-bold text-white mb-2">Welcome to Imara SACCO</h2>
              <p className="text-[#FAF7F1]">Empowering communities through cooperative finance</p>
            </div>
          </div>
        </section>

        {/* Animation Examples */}
        <section className="bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 rounded-2xl p-8 shadow-card">
          <h2 className="text-2xl font-bold text-[#292521] dark:text-white mb-6">
            Animation Examples
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            <div className="text-center">
              <div className="bg-[#493326] rounded-xl p-8 flex items-center justify-center mb-3">
                <ImaraLogoAdvanced 
                  size={64} 
                  variant="default"
                  className="transition-transform hover:scale-110 duration-300"
                />
              </div>
              <p className="text-sm text-[#746C64] dark:text-ink-400">Hover Scale</p>
            </div>

            <div className="text-center">
              <div className="bg-[#493326] rounded-xl p-8 flex items-center justify-center mb-3">
                <ImaraLogoAdvanced 
                  size={64} 
                  variant="default"
                  className="transition-transform hover:rotate-12 duration-500"
                />
              </div>
              <p className="text-sm text-[#746C64] dark:text-ink-400">Hover Rotate</p>
            </div>

            <div className="text-center">
              <div className="bg-[#493326] rounded-xl p-8 flex items-center justify-center mb-3">
                <ImaraLogoAdvanced 
                  size={64} 
                  variant="default"
                  className="animate-pulse"
                />
              </div>
              <p className="text-sm text-[#746C64] dark:text-ink-400">Pulse</p>
            </div>

            <div className="text-center">
              <div className="bg-[#493326] rounded-xl p-8 flex items-center justify-center mb-3">
                <ImaraLogoAdvanced 
                  size={64} 
                  variant="default"
                  className="hover:scale-105 transition-transform duration-300"
                />
              </div>
              <p className="text-sm text-[#746C64] dark:text-ink-300">Hover Scale</p>
            </div>
          </div>
        </section>

        {/* Download Instructions */}
        <section className="bg-[#FAF7F1] border border-[#E8E1D8] dark:bg-ink-800 rounded-2xl p-8">
          <h2 className="text-2xl font-bold text-[#292521] dark:text-white mb-4">
            How to Export Logo
          </h2>
          <div className="space-y-3 text-[#292521] dark:text-ink-300">
            <p><strong>As PNG:</strong> Right-click on any logo above → &quot;Save image as&quot; → Choose PNG format</p>
            <p><strong>As SVG:</strong> Open browser DevTools → Copy SVG code from the component files</p>
            <p><strong>High Resolution:</strong> SVG is vector-based, so it scales infinitely without quality loss</p>
            <p><strong>Code Location:</strong> <code className="bg-white dark:bg-ink-900 px-2 py-1 rounded">Frontend/src/components/common/ImaraLogo.jsx</code></p>
          </div>
        </section>
      </div>
    </div>
  );
};

export default LogoPreview;
