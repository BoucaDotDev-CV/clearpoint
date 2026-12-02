FROM mcr.microsoft.com/playwright:v1.64.0-noble
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && chown -R pwuser:pwuser /app
COPY --chown=pwuser:pwuser *.mjs ./
USER pwuser
ENV HOST=0.0.0.0 PORT=4318 NODE_ENV=production
EXPOSE 4318
CMD ["node", "server.mjs"]
