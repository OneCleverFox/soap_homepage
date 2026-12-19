import React from 'react';
import {
  Box,
  Container,
  Typography,
  Grid,
  Paper,
  Avatar,
  Card,
  CardContent,
  Chip,
  Stack,
  Divider
} from '@mui/material';
import { styled } from '@mui/material/styles';

const StyledCard = styled(Card)(({ theme }) => ({
  height: '100%',
  transition: 'transform 0.3s ease-in-out, box-shadow 0.3s ease-in-out',
  '&:hover': {
    transform: 'translateY(-8px)',
    boxShadow: theme.shadows[8],
  },
}));

const ProductCard = styled(Paper)(({ theme }) => ({
  padding: theme.spacing(3),
  textAlign: 'center',
  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  color: 'white',
  height: '100%',
  transition: 'transform 0.3s ease-in-out',
  '&:hover': {
    transform: 'scale(1.05)',
  },
}));

const TeamCard = styled(Card)(({ theme }) => ({
  padding: theme.spacing(2),
  textAlign: 'center',
  height: '100%',
  background: 'linear-gradient(45deg, #f5f7fa 0%, #c3cfe2 100%)',
  transition: 'all 0.3s ease-in-out',
  '&:hover': {
    transform: 'translateY(-5px)',
    boxShadow: theme.shadows[6],
  },
}));

const AboutPage = () => {
  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      {/* Header Section */}
      <Box textAlign="center" mb={6}>
        <Typography variant="h2" component="h1" gutterBottom sx={{ 
          background: 'linear-gradient(45deg, #667eea 30%, #764ba2 90%)',
          backgroundClip: 'text',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          fontWeight: 'bold',
          mb: 2
        }}>
          Das sind wir
        </Typography>
        <Typography variant="h6" color="text.secondary" sx={{ maxWidth: 800, mx: 'auto', lineHeight: 1.8 }}>
          Eine Patchwork-Familie mit einer besonderen Vision: Ralf und sein Sohn Jonas haben 
          ihre gemeinsame Leidenschaft für 3D-Druck, Gießkunst und handwerkliche Unikate entdeckt
        </Typography>
      </Box>

      {/* Our Story Section */}
      <Box mb={8}>
        <Typography variant="h4" component="h2" gutterBottom sx={{ 
          textAlign: 'center', 
          mb: 4,
          color: '#333'
        }}>
          <span style={{ marginRight: 16, fontSize: '1.5rem' }}></span>
          Unsere Geschichte
        </Typography>
        
        <Grid container spacing={4}>
          <Grid item xs={12} md={6}>
            <StyledCard>
              <CardContent sx={{ p: 4 }}>
                <Typography variant="h6" gutterBottom color="primary">
                  Jonas entdeckt seine Leidenschaft
                </Typography>
                <Typography variant="body1" paragraph sx={{ lineHeight: 1.8 }}>
                  Alles begann mit Jonas' Neugier auf das Selbermachen. 
                  Was zunächst als kindliches Interesse begann, entwickelte sich schnell zu einer 
                  echten Leidenschaft für das Handwerk.
                </Typography>
                <Typography variant="body1" sx={{ lineHeight: 1.8 }}>
                  Jonas war fasziniert davon, wie aus einer Idee und einfachen Materialien 
                  ein greifbares Lieblingsstück entsteht – und wollte unbedingt selbst lernen und mithelfen.
                </Typography>
              </CardContent>
            </StyledCard>
          </Grid>
          
          <Grid item xs={12} md={6}>
            <StyledCard>
              <CardContent sx={{ p: 4 }}>
                <Typography variant="h6" gutterBottom color="primary">
                  Vom Lernen zum Lehren
                </Typography>
                <Typography variant="body1" paragraph sx={{ lineHeight: 1.8 }}>
                  Jonas lernte schnell die Grundlagen und begann, 
                  eigene kreative Ideen einzubringen. Seine natürliche Begabung für 
                  Farben und Formen überraschte die ganze Familie.
                </Typography>
                <Typography variant="body1" sx={{ lineHeight: 1.8 }}>
                  Heute ist er nicht nur Schüler, sondern auch kreativer Partner, 
                  der mit seinen frischen Ideen unsere 3D-Drucke und Werkstücke bereichert und 
                  gleichzeitig wunderschönen Schmuck designt.
                </Typography>
              </CardContent>
            </StyledCard>
          </Grid>
        </Grid>
      </Box>

      {/* Product Areas Section */}
      <Box mb={8}>
        <Typography variant="h4" component="h2" gutterBottom sx={{ 
          textAlign: 'center', 
          mb: 4,
          color: '#333'
        }}>
          <span style={{ marginRight: 16, fontSize: '1.5rem' }}>🛠️</span>
          Unsere Produktbereiche
        </Typography>
        
        <Grid container spacing={4}>
          <Grid item xs={12} sm={6} md={3}>
            <ProductCard elevation={3}>
              <span style={{ fontSize: 60, marginBottom: 16, display: 'block' }}>🖨️</span>
              <Typography variant="h5" gutterBottom sx={{ fontWeight: 'bold' }}>
                3D-Druck
              </Typography>
              <Typography variant="body1" sx={{ lineHeight: 1.6 }}>
                Figuren, Dekoration und praktische Helfer aus dem 3D-Drucker – 
                aus sorgfältig ausgewählten Materialien und auf Wunsch individuell angepasst.
              </Typography>
            </ProductCard>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <ProductCard elevation={3} sx={{
              background: 'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
            }}>
              <span style={{ fontSize: 60, marginBottom: 16, display: 'block' }}>💡</span>
              <Typography variant="h5" gutterBottom sx={{ fontWeight: 'bold' }}>
                Werkstücke & Lichtelemente
              </Typography>
              <Typography variant="body1" sx={{ lineHeight: 1.6 }}>
                Gegossene Schalen, Vasen und Dekorationen sowie stimmungsvolle Lichtelemente – 
                jedes Stück ein handgefertigtes Unikat.
              </Typography>
            </ProductCard>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <ProductCard elevation={3} sx={{
              background: 'linear-gradient(135deg, #e3ffe7 0%, #d9e7ff 100%)',
            }}>
              <span style={{ fontSize: 60, marginBottom: 16, display: 'block' }}>✂️</span>
              <Typography variant="h5" gutterBottom sx={{ fontWeight: 'bold' }}>
                Plotterarbeiten
              </Typography>
              <Typography variant="body1" sx={{ lineHeight: 1.6 }}>
                Individuell geplottete Aufkleber, T-Shirts und persönliche Karten – 
                ganz nach Ihren Wünschen gestaltet.
              </Typography>
            </ProductCard>
          </Grid>

          <Grid item xs={12} sm={6} md={3}>
            <ProductCard elevation={3} sx={{
              background: 'linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%)',
            }}>
              <span style={{ fontSize: 60, marginBottom: 16, display: 'block' }}>💎</span>
              <Typography variant="h5" gutterBottom sx={{ fontWeight: 'bold' }}>
                Individueller Schmuck
              </Typography>
              <Typography variant="body1" sx={{ lineHeight: 1.6 }}>
                Jonas fertigt mit viel Liebe zum Detail einzigartige <strong>Halsketten</strong>, 
                <strong> Armbänder</strong> und <strong>Ringe</strong>.
              </Typography>
            </ProductCard>
          </Grid>
        </Grid>
      </Box>

      <Divider sx={{ my: 6 }} />

      {/* Team Section */}
      <Box mb={6}>
        <Typography variant="h4" component="h2" gutterBottom sx={{ 
          textAlign: 'center', 
          mb: 4,
          color: '#333'
        }}>
          <span style={{ marginRight: 16, fontSize: '1.5rem' }}>👨‍👩‍👦</span>
          Unser Team
        </Typography>
        
        <Grid container spacing={4}>
          {/* Ralf */}
          <Grid item xs={12} md={4}>
            <TeamCard>
              <Avatar
                sx={{ 
                  width: 100, 
                  height: 100, 
                  mx: 'auto', 
                  mb: 2,
                  background: 'linear-gradient(45deg, #667eea 30%, #764ba2 90%)',
                  fontSize: '2rem',
                  fontWeight: 'bold'
                }}
              >
                R
              </Avatar>
              <Typography variant="h5" gutterBottom color="primary">
                Ralf
              </Typography>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Werkstattleiter & Familienvater
              </Typography>
              <Stack direction="row" spacing={1} justifyContent="center" mb={2}>
                <Chip 
                  label="3D-Druck" 
                  variant="outlined" 
                  size="small"
                />
                <Chip 
                  label="Qualitätskontrolle" 
                  variant="outlined" 
                  size="small"
                />
              </Stack>
              <Typography variant="body2" sx={{ lineHeight: 1.6 }}>
                Der erfahrene Kopf hinter unseren 3D-Drucken und Werkstücken. 
                Ralf bringt Expertise und Leidenschaft für langlebige Produkte mit.
              </Typography>
            </TeamCard>
          </Grid>

          {/* Jonas */}
          <Grid item xs={12} md={4}>
            <TeamCard sx={{
              background: 'linear-gradient(45deg, #ffecd2 0%, #fcb69f 100%)',
            }}>
              <Avatar
                sx={{ 
                  width: 100, 
                  height: 100, 
                  mx: 'auto', 
                  mb: 2,
                  background: 'linear-gradient(45deg, #ff9a9e 0%, #fecfef 100%)',
                  fontSize: '2rem',
                  fontWeight: 'bold',
                  color: '#333'
                }}
              >
                J
              </Avatar>
              <Typography variant="h5" gutterBottom sx={{ color: '#333' }}>
                Jonas
              </Typography>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Nachwuchs-Designer & Schmuckgestalter
              </Typography>
              <Stack direction="row" spacing={1} justifyContent="center" mb={2} sx={{ flexWrap: 'wrap' }}>
                <Chip 
                  label="Gießen" 
                  variant="filled" 
                  size="small"
                  sx={{ backgroundColor: 'rgba(255,255,255,0.8)', color: '#333' }}
                />
                <Chip 
                  label="Halsketten" 
                  variant="filled" 
                  size="small"
                  sx={{ backgroundColor: 'rgba(255,255,255,0.8)', color: '#333' }}
                />
                <Chip 
                  label="Armbänder" 
                  variant="filled" 
                  size="small"
                  sx={{ backgroundColor: 'rgba(255,255,255,0.8)', color: '#333' }}
                />
                <Chip 
                  label="Ringe" 
                  variant="filled" 
                  size="small"
                  sx={{ backgroundColor: 'rgba(255,255,255,0.8)', color: '#333' }}
                />
              </Stack>
              <Typography variant="body2" sx={{ lineHeight: 1.6, color: '#333' }}>
                Das kreative Talent der Familie! Jonas zeigt erstaunliche Begabung sowohl beim 
                Gießen und Gestalten von Werkstücken als auch in der Schmuckkunst. 
                Seine frischen Ideen bereichern jedes Projekt.
              </Typography>
            </TeamCard>
          </Grid>

          {/* Sandra */}
          <Grid item xs={12} md={4}>
            <TeamCard>
              <Avatar
                sx={{ 
                  width: 100, 
                  height: 100, 
                  mx: 'auto', 
                  mb: 2,
                  background: 'linear-gradient(45deg, #a8edea 0%, #fed6e3 100%)',
                  fontSize: '2rem',
                  fontWeight: 'bold',
                  color: '#333'
                }}
              >
                S
              </Avatar>
              <Typography variant="h5" gutterBottom color="primary">
                Sandra
              </Typography>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Kreative Allrounderin & Designerin
              </Typography>
              <Stack direction="row" spacing={1} justifyContent="center" mb={2} sx={{ flexWrap: 'wrap' }}>
                <Chip 
                  label="Plotten" 
                  variant="outlined" 
                  size="small"
                />
                <Chip 
                  label="T-Shirts" 
                  variant="outlined" 
                  size="small"
                />
                <Chip 
                  label="Karten" 
                  variant="outlined" 
                  size="small"
                />
                <Chip 
                  label="Holzmöbel" 
                  variant="outlined" 
                  size="small"
                />
              </Stack>
              <Typography variant="body2" sx={{ lineHeight: 1.6 }}>
                Sandra ist unsere kreative Visionärin! Sie fertigt individuelle 
                geplotterte Aufkleber, T-Shirts und persönliche Karten. Ihre 
                Leidenschaft fürs Basteln zeigt sich besonders beim Gestalten 
                von Holzmöbelstücken und der individuellen Umsetzung von Kundenwünschen.
              </Typography>
            </TeamCard>
          </Grid>
        </Grid>
      </Box>

      {/* Family Creative Projects Section */}
      <Box textAlign="center" sx={{ 
        background: 'linear-gradient(135deg, #e3ffe7 0%, #d9e7ff 100%)',
        borderRadius: 3,
        py: 5,
        px: 3,
        mb: 4
      }}>
        <Typography variant="h5" gutterBottom color="primary">
          <span style={{ marginRight: 8, fontSize: '1.2rem' }}>🎨</span>
          Unsere kreativen Familienprojekte
        </Typography>
        <Typography variant="h6" gutterBottom sx={{ mt: 3, mb: 2 }}>
          Gießkunst & Lichtelemente
        </Typography>
        <Typography variant="body1" sx={{ 
          maxWidth: 800, 
          mx: 'auto', 
          lineHeight: 1.8,
          fontSize: '1.1rem',
          mb: 3
        }}>
          Gemeinsam gießen Jonas, Ralf und Sandra wunderschöne Formen wie Schalen, 
          Vasen und Lichtelemente. Diese werden anschließend individuell gestaltet, 
          wodurch jedes Stück zu einem einzigartigen Kunstwerk wird.
        </Typography>
        
        <Box sx={{ 
          display: 'flex', 
          justifyContent: 'center', 
          gap: 2, 
          flexWrap: 'wrap',
          mt: 2 
        }}>
          <Chip 
            label="Schalen" 
            variant="filled" 
            sx={{ backgroundColor: '#e8f5e8', color: '#2e7d32' }}
          />
          <Chip 
            label="Vasen" 
            variant="filled" 
            sx={{ backgroundColor: '#e8f5e8', color: '#2e7d32' }}
          />
          <Chip 
            label="Lichtelemente" 
            variant="filled" 
            sx={{ backgroundColor: '#e8f5e8', color: '#2e7d32' }}
          />
          <Chip 
            label="Familienprojekt" 
            variant="filled" 
            sx={{ backgroundColor: '#e8f5e8', color: '#2e7d32' }}
          />
        </Box>
      </Box>

      {/* Values Section */}
      <Box textAlign="center" sx={{ 
        background: 'linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%)',
        borderRadius: 3,
        py: 4,
        px: 3
      }}>
        <Typography variant="h5" gutterBottom color="primary">
          <span style={{ marginRight: 8, fontSize: '1.2rem' }}>💝</span>
          Unsere Werte
        </Typography>
        <Typography variant="body1" sx={{ 
          maxWidth: 800, 
          mx: 'auto', 
          lineHeight: 1.8,
          fontSize: '1.1rem'
        }}>
          Familie, Qualität und Kreativität stehen im Mittelpunkt unseres Schaffens. 
          Jedes Produkt wird mit Liebe gefertigt und spiegelt unsere gemeinsame 
          Leidenschaft für handwerkliche Perfektion wider. Vom 3D-Druck über Sandras 
          Plotterarbeiten bis hin zu unseren gemeinsamen Guss-Projekten – jeder trägt seine besonderen 
          Talente zu unserem Familienunternehmen bei und erschafft dadurch einzigartige Glücksmomente.
        </Typography>
      </Box>
    </Container>
  );
};

export default AboutPage;