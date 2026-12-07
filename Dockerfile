# Serveur en ligne Examens Blancs
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY . .
# Compile tous les fichiers .java et range les fichiers web, que le dépôt soit « à plat » ou en dossiers
RUN mkdir -p /out/web \
 && find . -name '*.java' > sources.txt \
 && javac -encoding UTF-8 -d /out @sources.txt \
 && for f in index.html style.css app.js icon.png; do \
      p=$(find . -name "$f" -not -path './packaging/*' -not -path './dist/*' -not -path './out/*' | head -n1); \
      cp "$p" /out/web/; \
    done

FROM eclipse-temurin:21-jre
COPY --from=build /out /app
ENV EB_CLOUD=1 EB_DATA=/data PORT=8765
VOLUME /data
EXPOSE 8765
CMD ["java", "-Djava.awt.headless=true", "-cp", "/app", "app.examens.Main", "--cloud"]
