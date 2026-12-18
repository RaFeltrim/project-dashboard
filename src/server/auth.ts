import NextAuth, { type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { prisma } from "../lib/prisma";
import { LOGIN_RATE_LIMIT } from "../lib/limits";
import { peekRateLimit, recordRateLimitHit, resetRateLimit } from "../lib/rateLimit";

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }
        // Tetos baratos antes do bcrypt (hash de entrada gigante é DoS).
        if (credentials.email.length > 254 || credentials.password.length > 128) {
          return null;
        }

        // Rate limit de falhas por e-mail+IP: sem isso, brute force
        // ilimitado queimando bcrypt a cada tentativa.
        const forwardedFor = req?.headers?.["x-forwarded-for"];
        const ip = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)
          ?.split(",")[0]
          ?.trim();
        const rateKey = `login:${credentials.email.toLowerCase()}:${ip ?? "sem-ip"}`;
        if (!peekRateLimit(rateKey, LOGIN_RATE_LIMIT).allowed) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email }
        });

        if (!user) {
          recordRateLimitHit(rateKey, LOGIN_RATE_LIMIT);
          return null;
        }

        const isPasswordValid = await compare(credentials.password, user.passwordHash);

        if (!isPasswordValid) {
          recordRateLimitHit(rateKey, LOGIN_RATE_LIMIT);
          return null;
        }

        resetRateLimit(rateKey);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
        };
      }
    })
  ],
  session: {
    strategy: "jwt"
  },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
      }
      return session;
    }
  }
};
