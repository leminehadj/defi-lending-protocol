import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  CircleDollarSign,
  Compass,
  Github,
  LayoutDashboard,
  Menu,
  Search,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { markets, positions } from "./data";
import type { Market, TransactionMode } from "./types";
import { MarketTable } from "./components/MarketTable";
import { MetricCard } from "./components/MetricCard";
import { PortfolioChart } from "./components/PortfolioChart";
import { TokenIcon } from "./components/TokenIcon";
import { TransactionPanel } from "./components/TransactionPanel";

const compactUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

function truncateAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function App() {
  const [account, setAccount] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState<{ mode: TransactionMode; market: Market } | null>(null);
  const [activeView, setActiveView] = useState("Overview");
  const [walletMessage, setWalletMessage] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const filteredMarkets = useMemo(
    () => markets.filter((market) => `${market.symbol} ${market.name}`.toLowerCase().includes(query.toLowerCase())),
    [query],
  );

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInput.current?.focus();
      }
      if (event.key === "Escape") {
        setAction(null);
        setMobileNav(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  useEffect(() => {
    if (!walletMessage) return;
    const timeout = window.setTimeout(() => setWalletMessage(""), 4500);
    return () => window.clearTimeout(timeout);
  }, [walletMessage]);

  const connectWallet = async () => {
    if (!window.ethereum) {
      setWalletMessage("No browser wallet found. You can still explore the sample account.");
      return;
    }
    try {
      const accounts = (await window.ethereum.request({ method: "eth_requestAccounts" })) as string[];
      setAccount(accounts[0] ?? "");
      setWalletMessage(accounts[0] ? "Wallet connected." : "No wallet account was selected.");
    } catch {
      setWalletMessage("Wallet connection was cancelled.");
    }
  };

  const openAction = (mode: TransactionMode, market: Market) => setAction({ mode, market });

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar--open" : ""}`}>
        <div className="brand">
          <span className="brand__mark">A</span>
          <span>Aurelius</span>
          <button className="mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X /></button>
        </div>

        <nav className="sidebar__nav" aria-label="Primary navigation">
          <span className="nav-label">Platform</span>
          {[
            { label: "Overview", icon: LayoutDashboard },
            { label: "Markets", icon: Compass },
            { label: "Portfolio", icon: Activity },
          ].map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={activeView === label ? "active" : ""}
              onClick={() => {
                setActiveView(label);
                setMobileNav(false);
                document.getElementById(label.toLowerCase())?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}

          <span className="nav-label nav-label--second">Resources</span>
          <a href="#protocol"><ShieldCheck size={18} /><span>Risk & security</span></a>
          <a href="#docs"><BookOpen size={18} /><span>Documentation</span></a>
        </nav>

        <div className="sidebar__card">
          <div><ShieldCheck size={17} /><span>Protocol v1</span></div>
          <p>A small lending market built around clear accounting and visible risk.</p>
          <a href="https://github.com/leminehadj/aurelius-defi" target="_blank" rel="noreferrer">View repository <ArrowUpRight size={14} /></a>
        </div>

        <div className="sidebar__footer">
          <span className="status-dot" /> Local demo
        </div>
      </aside>

      {mobileNav && <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}

      <main>
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu /></button>
          <div className="search">
            <Search size={17} />
            <input
              ref={searchInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search markets"
              aria-label="Search markets"
            />
            <kbd>⌘ K</kbd>
          </div>
          <div className="topbar__actions">
            <span className="network-pill" title="Sample Ethereum market"><span /> Ethereum</span>
            <button className="wallet-button" onClick={connectWallet}>
              <Wallet size={17} />
              {account ? truncateAddress(account) : "Connect wallet"}
            </button>
          </div>
        </header>

        {walletMessage && <div className="wallet-toast" role="status">{walletMessage}</div>}

        <div className="content">
          <section className="hero" id="overview">
            <div>
              <span className="eyebrow">Lending overview</span>
              <h1>Your lending position</h1>
              <p>Track supplied assets, outstanding debt, and the room left before liquidation.</p>
            </div>
            <div className="hero__actions">
              <button className="secondary-button" onClick={() => openAction("borrow", markets[1])}>
                <ArrowDownToLine size={17} /> Borrow
              </button>
              <button className="primary-button" onClick={() => openAction("supply", markets[0])}>
                <CircleDollarSign size={17} /> Supply assets
              </button>
            </div>
          </section>

          <section className="metrics" aria-label="Protocol metrics">
            <MetricCard label="Net portfolio value" value="$15,664.36" detail="+$642.19 this month" icon={Wallet} accent />
            <MetricCard label="Net APY" value="4.62%" detail="Weighted across positions" icon={Activity} />
            <MetricCard label="Health factor" value="2.18" detail="Low liquidation risk" icon={ShieldCheck} />
            <MetricCard label="Available liquidity" value="$112.8M" detail="Across four markets" icon={Compass} />
          </section>

          <section className="overview-grid" id="portfolio">
            <article className="panel portfolio-panel">
              <div className="panel__header">
                <div>
                  <span className="eyebrow">Portfolio performance</span>
                  <div className="portfolio-total">
                    <h2>$15,664.36</h2>
                    <span>+4.28%</span>
                  </div>
                </div>
                <span className="period-select">Last 30 days</span>
              </div>
              <PortfolioChart />
            </article>

            <article className="panel position-panel">
              <div className="panel__header">
                <div>
                  <span className="eyebrow">Borrowing power</span>
                  <h2>61.4%</h2>
                </div>
                <span className="risk-badge">Low risk</span>
              </div>
              <div className="health-ring" style={{ "--health": "61.4%" } as React.CSSProperties}>
                <div><strong>$12,380</strong><span>of $20,165</span></div>
              </div>
              <div className="health-legend">
                <span><i className="safe" /> Used</span>
                <span><i /> Available</span>
              </div>
              <p>Liquidation begins at <strong>80%</strong> borrowed capacity.</p>
            </article>
          </section>

          <section className="panel markets-panel" id="markets">
            <div className="panel__header markets-heading">
              <div>
                <span className="eyebrow">Sample market data</span>
                <h2>Markets</h2>
              </div>
              <span className="market-count">{markets.length} active markets</span>
            </div>
            {filteredMarkets.length ? (
              <MarketTable markets={filteredMarkets} onAction={openAction} />
            ) : (
              <div className="empty-state">No markets match “{query}”.</div>
            )}
          </section>

          <section className="panel positions-panel">
            <div className="panel__header markets-heading">
              <div>
                <span className="eyebrow">Wallet overview</span>
                <h2>Your positions</h2>
              </div>
              {!account && <span className="demo-badge">Sample account</span>}
            </div>
            <div className="position-list">
              {positions.map((position) => {
                const market = markets.find((item) => item.symbol === position.symbol)!;
                return (
                  <article className="position-row" key={position.symbol}>
                    <div className="asset-cell">
                      <TokenIcon symbol={position.symbol} />
                      <div><strong>{position.symbol}</strong><span>{market.name}</span></div>
                    </div>
                    <div><span>Supplied</span><strong>{position.supplied.toLocaleString()} {position.symbol}</strong><small>{compactUsd.format(position.supplyUsd)}</small></div>
                    <div><span>Borrowed</span><strong>{position.borrowed.toLocaleString()} {position.symbol}</strong><small>{compactUsd.format(position.borrowUsd)}</small></div>
                    <div><span>Net APY</span><strong className="positive">{position.supplyUsd ? market.supplyApy.toFixed(2) : `−${market.borrowApy.toFixed(2)}`}%</strong></div>
                    <div className="position-row__actions">
                      <button onClick={() => openAction("supply", market)}>Supply</button>
                      <button onClick={() => openAction("borrow", market)}>Borrow</button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="protocol-banner" id="protocol">
            <div className="protocol-banner__icon"><ShieldCheck /></div>
            <div>
              <span className="eyebrow">Security by design</span>
              <h2>Risk controls you can inspect.</h2>
              <p>Non-custodial markets, explicit collateral thresholds, stale-price protection, pause controls, and share-based interest accounting.</p>
            </div>
            <div className="protocol-stats">
              <div><strong>11</strong><span>Contract tests</span></div>
              <div><strong>4</strong><span>Sample markets</span></div>
              <div><strong>1h</strong><span>Max price age</span></div>
            </div>
          </section>

          <footer id="docs">
            <div className="brand"><span className="brand__mark">A</span><span>Aurelius</span></div>
            <p>Experimental software for educational and portfolio use. Not financial advice.</p>
            <a href="https://github.com/leminehadj/aurelius-defi" target="_blank" rel="noreferrer"><Github size={17} /> GitHub</a>
          </footer>
        </div>
      </main>

      {action && (
        <TransactionPanel
          {...action}
          connected={Boolean(account)}
          onConnect={connectWallet}
          onClose={() => setAction(null)}
        />
      )}
    </div>
  );
}

export default App;
