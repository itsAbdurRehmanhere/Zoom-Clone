import "dotenv/config";

for (const key of ["MONGODB_URI", "JWT_SECRET"]) {
  if (!process.env[key]) {
    console.error(`Missing environment variable: ${key}`);
    process.exit(1);
  }
}

export const env = {
  port: Number(process.env.PORT) || 8000,
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "4h",
  frontendOrigin: process.env.FRONTEND_ORIGIN || "http://localhost:5173",
  meteredDomain: process.env.METERED_DOMAIN || "",
  meteredApiKey: process.env.METERED_TURN_API_KEY || "",
  meetingMinutes: Number(process.env.MEETING_MINUTES) || 60,
};