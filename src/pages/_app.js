import "src/styles/dashboard.css";
import Head from "next/head";
import { Fraunces, Outfit } from "next/font/google";
import { StytchProvider } from "@stytch/nextjs";
import { createStytchUIClient } from "@stytch/nextjs/ui";

const display = Fraunces({ subsets: ["latin"], variable: "--font-display" });
const sans = Outfit({ subsets: ["latin"], variable: "--font-sans" });

const stytch = createStytchUIClient(
  process.env.NEXT_PUBLIC_STYTCH_PUBLIC_TOKEN || "public-token-test-placeholder-not-real",
);

export default function App({ Component, pageProps }) {
  return (
    <div className={`${display.variable} ${sans.variable}`}>
      <Head>
        <title>Inner Turn desk</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.svg" />
      </Head>
      <StytchProvider stytch={stytch}>
        <Component {...pageProps} />
      </StytchProvider>
    </div>
  );
}
