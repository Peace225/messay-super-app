import React, { useMemo, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import api from '../src/services/api';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, StatusBar, ScrollView, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

export default function PassengerInfo(){
  const { depart, destination, date, heure, duree, prix, company, color, companyId, destinationId, gare, gareId, seats, total, siege_auto, affectation_id, affectationId } = useLocalSearchParams();
  const companyColor = (color as string)||'#0B4DA1';
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  // Après un résultat réseau incertain, ne jamais générer une seconde réservation.
  const attemptedRef = useRef(false);
  const requestIdRef = useRef<string | null>(null);
  const departureId = typeof affectation_id === 'string' ? affectation_id : typeof affectationId === 'string' ? affectationId : '';
  const validDepartureId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(departureId);

  const [nom,setNom]=useState('');
  const [phone,setPhone]=useState('');
  const [email,setEmail]=useState('');
  const [piece,setPiece]=useState('');

  const isAutoSeat = String(siege_auto)==='true';
  const seatList = useMemo(()=>{
    const s = String(seats||'1').trim();
    if(!s || s==='auto') return ['1'];
    return s.split(',').map(x=>x.trim()).filter(Boolean);
  },[seats]);

  const totalNum = useMemo(()=> parseInt(String(total||prix||'0').replace(/[^0-9]/g,''))||0,[total,prix]);
  const unitPrice = useMemo(()=> parseInt(String(prix||'0').replace(/[^0-9]/g,''))|| totalNum,[prix,totalNum]);

  const validate = ()=>{
    const n = nom.trim();
    if(n.length<3) { Alert.alert('Nom invalide','Entre ton nom complet (min 3 lettres)'); return false; }
    const ph = phone.replace(/\s/g,'');
    if(ph.length<10 || !/^[0-9+]+$/.test(ph)){ Alert.alert('Téléphone invalide','Ex: 07 08 12 34 56 / +225...'); return false; }
    if(email.trim().length>0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())){ Alert.alert('Email invalide','Vérifie ton email'); return false; }
    return true;
  };

  const onNext = async () => {
    if (submitting || attemptedRef.current) return;
    if (!validate()) return;
    if (!validDepartureId) {
      Alert.alert('Départ indisponible', 'Aucun identifiant de départ réel. Revenez aux résultats et choisissez un départ disponible.');
      return;
    }
    attemptedRef.current = true;
    setSubmitting(true);
    try {
      const requestId = requestIdRef.current ?? Crypto.randomUUID();
      requestIdRef.current = requestId;
      const response = await api.post<unknown>('/interurbain/mobile/reservations', {
        affectation_id: departureId,
        request_id: requestId,
      });
      const hold: unknown = response.data;
      if (!hold || typeof hold !== 'object' || Array.isArray(hold)) {
        throw new Error('REPONSE_RESERVATION_INVALIDE');
      }
      const item = hold as Record<string, unknown>;
      if (typeof item.reservation_id !== 'string' ||
          !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(item.reservation_id) ||
          item.statut !== 'EN_ATTENTE' ||
          typeof item.expire_le !== 'string' ||
          !Number.isFinite(Date.parse(item.expire_le)) ||
          Date.parse(item.expire_le) <= Date.now() ||
          item.billet_emis !== false) {
        throw new Error('RESERVATION_NON_VERIFIEE');
      }
      router.push({
        pathname: '/checkout',
        params: {
          reservation_id: item.reservation_id,
          nom: nom.trim(),
          phone: phone.trim(),
          company: String(company || ''),
          depart: String(depart || ''),
          destination: String(destination || ''),
        },
      });
    } catch {
      Alert.alert(
        'Réservation non confirmée',
        'Impossible de confirmer votre réservation. Aucun paiement ni billet n’a été créé. Revenez aux départs et vérifiez la disponibilité avant de recommencer.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const canContinue = !submitting && !attemptedRef.current && validDepartureId && nom.trim().length>=3 && phone.trim().length>=10;

  return(
    <View style={s.c}>
      <StatusBar barStyle="light-content"/>
      <LinearGradient colors={[companyColor,companyColor]} style={s.h}>
        <SafeAreaView edges={['top']}>
          <View style={s.hb}>
            <TouchableOpacity onPress={()=>router.back()} hitSlop={12}><Ionicons name="chevron-back" size={24} color="#FFF"/></TouchableOpacity>
            <Text style={s.ht}>Infos passager</Text>
            <View style={{width:24}}/>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
      <ScrollView contentContainerStyle={{padding:16, paddingBottom:140}} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Résumé */}
        <View style={s.summary}>
          <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
            <Text style={s.sumTitle}>{depart} → {destination}</Text>
            <View style={[s.badge,{backgroundColor:companyColor+'18',borderColor:companyColor+'30'}]}><Text style={[s.badgeT,{color:companyColor}]}>{company as string}</Text></View>
          </View>
          <Text style={s.sumSub}>{date} • {heure} • {duree||'Trajet direct'}</Text>
          <Text style={s.sumSub} numberOfLines={1}><Ionicons name="location" size={11} color="#6B7280"/> {gare as string}</Text>
          <View style={s.divider}/>
          <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
            <Text style={s.placeTxt}>
              1 place • Siège attribué par la compagnie après paiement
            </Text>
            <Text style={[s.total,{color:companyColor}]}>Tarif confirmé par MESSAY</Text>
          </View>
          {!validDepartureId && <Text style={s.sumSub}>Départ non disponible pour une réservation sécurisée.</Text>}
        </View>

        <Text style={s.label}>Nom complet *</Text>
        <TextInput value={nom} onChangeText={setNom} placeholder="Kouamé Jean" placeholderTextColor="#9CA3AF" autoCapitalize="words" returnKeyType="next" style={[s.input, nom.trim().length>=3 && s.inputOk]}/>

        <Text style={s.label}>Téléphone WhatsApp *</Text>
        <TextInput value={phone} onChangeText={setPhone} placeholder="07 08 12 34 56" placeholderTextColor="#9CA3AF" keyboardType="phone-pad" maxLength={16} style={[s.input, phone.trim().length>=10 && s.inputOk]}/>

        <Text style={s.label}>Email (optionnel, pour reçu)</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="jean@email.com" placeholderTextColor="#9CA3AF" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} style={s.input}/>

        <Text style={s.label}>N° Pièce d'identité (optionnel)</Text>
        <TextInput value={piece} onChangeText={setPiece} placeholder="CNI / Passeport" placeholderTextColor="#9CA3AF" autoCapitalize="characters" style={s.input}/>

        <View style={s.infoBox}><Ionicons name="shield-checkmark" size={14} color="#059669"/><Text style={s.infoBoxT}>Tes infos servent uniquement pour le billet et la vérification à l'embarquement.</Text></View>
      </ScrollView>

      <View style={s.bottom}>
        <View style={{flex:1}}>
          <Text style={s.bottomLabel}>Total à payer</Text>
          <Text style={[s.bottomTotal,{color:companyColor}]}>Calculé par le serveur</Text>
        </View>
        <TouchableOpacity style={[s.btn,{backgroundColor:companyColor, opacity: canContinue?1:0.45}]} disabled={!canContinue} onPress={onNext} activeOpacity={0.9}>
          <Text style={s.btnT}>{submitting ? 'Réservation en cours…' : 'Réserver puis payer'}</Text><Ionicons name="arrow-forward" size={16} color="#FFF"/>
        </TouchableOpacity>
      </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s=StyleSheet.create({
  c:{flex:1,backgroundColor:'#F8F9FA'}, h:{paddingBottom:14,borderBottomLeftRadius:18,borderBottomRightRadius:18}, hb:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:16,paddingTop:8}, ht:{color:'#FFF',fontWeight:'900',fontSize:16},
  summary:{backgroundColor:'#FFF',borderRadius:18,padding:16,borderWidth:1,borderColor:'#E5E7EB',marginBottom:18,elevation:2,shadowColor:'#000',shadowOpacity:0.05,shadowRadius:8}, sumTitle:{fontWeight:'900',fontSize:16,color:'#111'}, badge:{paddingHorizontal:8,paddingVertical:3,borderRadius:8,borderWidth:1}, badgeT:{fontSize:10,fontWeight:'800'}, sumSub:{fontSize:12,color:'#6B7280',marginTop:5}, divider:{height:1,backgroundColor:'#F3F4F6',marginVertical:12}, placeTxt:{fontSize:12,color:'#374151',fontWeight:'600'}, total:{fontWeight:'900',fontSize:18}, unit:{fontSize:10,color:'#9CA3AF',marginTop:2,textAlign:'right'},
  label:{fontSize:12,fontWeight:'800',marginTop:14,marginBottom:7,color:'#111827'}, input:{backgroundColor:'#FFF',borderWidth:1.5,borderColor:'#E5E7EB',borderRadius:14,height:50,paddingHorizontal:14,fontWeight:'600',fontSize:14,color:'#111'}, inputOk:{borderColor:'#10B981',backgroundColor:'#F0FDF4'},
  infoBox:{flexDirection:'row',gap:8,backgroundColor:'#ECFDF5',borderWidth:1,borderColor:'#BBF7D0',padding:10,borderRadius:12,marginTop:16,alignItems:'flex-start'}, infoBoxT:{flex:1,fontSize:11,color:'#065F46',lineHeight:15},
  bottom:{position:'absolute',bottom:0,left:0,right:0,backgroundColor:'#FFF',padding:16,borderTopWidth:1,borderTopColor:'#E5E7EB',flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:12}, bottomLabel:{fontSize:10,color:'#9CA3AF',fontWeight:'700',textTransform:'uppercase'}, bottomTotal:{fontSize:18,fontWeight:'900'}, btn:{height:52,borderRadius:14,justifyContent:'center',alignItems:'center',flexDirection:'row',gap:8,paddingHorizontal:20,elevation:2}, btnT:{color:'#FFF',fontWeight:'900',fontSize:14}
});